import { Application, Container, Graphics } from 'pixi.js';
import { getThemeTokens } from '../tokens.ts';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface CanvasApp {
  app: Application;
  world: Container;
  sceneLayer: Container;
  previewLayer: Container;
  overlayLayer: Container;
  getCamera(): CameraState;
  setCamera(x: number, y: number, zoom: number): void;
  resetCamera(): void;
  zoomBy(factor: number): void;
  zoomToFit(bounds: { x: number; y: number; w: number; h: number } | null): void;
  toggleGrid(): boolean;
  isGridVisible(): boolean;
  screenToWorld(screenX: number, screenY: number): Point;
  worldToScreen(worldX: number, worldY: number): Point;
  isSpacePressed(): boolean;
  onCameraChange(listener: (cam: CameraState) => void): () => void;
  destroy(): void;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4.0;
const GRID_SPACING = 32;

export async function createCanvasApp(host: HTMLElement): Promise<CanvasApp> {
  const app = new Application();
  const theme = getThemeTokens();
  await app.init({
    resizeTo: host,
    background: theme.bgCanvas,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });

  app.canvas.style.display = 'block';
  app.canvas.style.width = '100%';
  app.canvas.style.height = '100%';
  host.appendChild(app.canvas);

  const gridLayer = new Graphics();
  const world = new Container();
  const sceneLayer = new Container();
  const previewLayer = new Container();
  const overlayLayer = new Container();

  world.addChild(sceneLayer);
  world.addChild(previewLayer);

  app.stage.addChild(gridLayer);
  app.stage.addChild(world);
  app.stage.addChild(overlayLayer);

  // Center initial camera near (0, 0) in world space
  world.position.set(host.clientWidth * 0.5, host.clientHeight * 0.5);
  world.scale.set(1);

  const cameraListeners = new Set<(cam: CameraState) => void>();
  let gridVisible = true;

  function getCamera(): CameraState {
    return {
      x: world.position.x,
      y: world.position.y,
      zoom: world.scale.x,
    };
  }

  function drawGrid(): void {
    const w = app.screen.width;
    const h = app.screen.height;
    const zoom = world.scale.x;
    const camX = world.position.x;
    const camY = world.position.y;

    gridLayer.clear();
    if (!gridVisible) return;

    // Adapt grid density so dots never crowd when zoomed far out
    let step = GRID_SPACING;
    while (step * zoom < 16) {
      step *= 2;
    }
    while (step * zoom > 96) {
      step /= 2;
    }

    const screenStep = step * zoom;
    const startX = ((camX % screenStep) + screenStep) % screenStep;
    const startY = ((camY % screenStep) + screenStep) % screenStep;

    const majorStep = step * 4;
    const majorScreenStep = majorStep * zoom;

    // Batch all minor grid lines into one Graphics stroke call for smooth 60fps panning
    for (let x = startX; x <= w; x += screenStep) {
      gridLayer.moveTo(x, 0).lineTo(x, h);
    }
    for (let y = startY; y <= h; y += screenStep) {
      gridLayer.moveTo(0, y).lineTo(w, y);
    }
    gridLayer.stroke({ color: getThemeTokens().gridMinorNum, width: 1, alpha: 0.7 });

    if (majorScreenStep >= 48) {
      const majorStartX = ((camX % majorScreenStep) + majorScreenStep) % majorScreenStep;
      const majorStartY = ((camY % majorScreenStep) + majorScreenStep) % majorScreenStep;
      for (let x = majorStartX; x <= w; x += majorScreenStep) {
        gridLayer.moveTo(x, 0).lineTo(x, h);
      }
      for (let y = majorStartY; y <= h; y += majorScreenStep) {
        gridLayer.moveTo(0, y).lineTo(w, y);
      }
      gridLayer.stroke({ color: getThemeTokens().gridMajorNum, width: 1, alpha: 0.85 });
    }

    // Subtle origin crosshair so users always have a spatial anchor
    if (camX >= -20 && camX <= w + 20 && camY >= -20 && camY <= h + 20) {
      gridLayer
        .moveTo(camX - 10, camY)
        .lineTo(camX + 10, camY)
        .moveTo(camX, camY - 10)
        .lineTo(camX, camY + 10)
        .stroke({ color: getThemeTokens().gridOriginNum, width: 1, alpha: 0.9 });
    }
  }

  function emitCamera(): void {
    drawGrid();
    const cam = getCamera();
    for (const listener of cameraListeners) {
      listener(cam);
    }
  }

  function setCamera(x: number, y: number, zoom: number): void {
    const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    world.position.set(x, y);
    world.scale.set(clampedZoom);
    emitCamera();
  }

  function resetCamera(): void {
    setCamera(app.screen.width * 0.5, app.screen.height * 0.5, 1);
  }

  function zoomBy(factor: number): void {
    const cx = app.screen.width * 0.5;
    const cy = app.screen.height * 0.5;
    const oldZoom = world.scale.x;
    const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, oldZoom * factor));
    const wx = (cx - world.position.x) / oldZoom;
    const wy = (cy - world.position.y) / oldZoom;
    setCamera(cx - wx * newZoom, cy - wy * newZoom, newZoom);
  }

  function zoomToFit(bounds: { x: number; y: number; w: number; h: number } | null): void {
    if (!bounds || bounds.w <= 0 || bounds.h <= 0) {
      resetCamera();
      return;
    }
    const pad = 120;
    const availW = Math.max(200, app.screen.width - pad * 2);
    const availH = Math.max(200, app.screen.height - pad * 2);
    const zoom = Math.min(
      1.5,
      Math.max(MIN_ZOOM, Math.min(availW / bounds.w, availH / bounds.h))
    );
    const cx = bounds.x + bounds.w / 2;
    const cy = bounds.y + bounds.h / 2;
    setCamera(app.screen.width * 0.5 - cx * zoom, app.screen.height * 0.5 - cy * zoom, zoom);
  }

  function toggleGrid(): boolean {
    gridVisible = !gridVisible;
    drawGrid();
    return gridVisible;
  }

  function screenToWorld(screenX: number, screenY: number): Point {
    return {
      x: (screenX - world.position.x) / world.scale.x,
      y: (screenY - world.position.y) / world.scale.y,
    };
  }

  function worldToScreen(worldX: number, worldY: number): Point {
    return {
      x: worldX * world.scale.x + world.position.x,
      y: worldY * world.scale.y + world.position.y,
    };
  }

  let spaceDown = false;
  let panning = false;
  let panPointerId: number | null = null;
  let lastPanX = 0;
  let lastPanY = 0;

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'TEXTAREA' || tag === 'INPUT' || target.isContentEditable;
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Space' && !isEditableTarget(e.target)) {
      if (!spaceDown) {
        spaceDown = true;
        if (!panning) {
          app.canvas.style.cursor = 'grab';
        }
      }
      e.preventDefault();
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space') {
      spaceDown = false;
      if (!panning) {
        app.canvas.style.cursor = '';
      }
    }
  }

  function onWindowBlur(): void {
    spaceDown = false;
    panning = false;
    panPointerId = null;
    app.canvas.style.cursor = '';
  }

  function onPointerDown(e: PointerEvent): void {
    const isMiddle = e.button === 1;
    const isSpacePan = e.button === 0 && spaceDown;
    if (!isMiddle && !isSpacePan) return;

    panning = true;
    panPointerId = e.pointerId;
    lastPanX = e.clientX;
    lastPanY = e.clientY;
    app.canvas.style.cursor = 'grabbing';
    app.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  }

  function onPointerMove(e: PointerEvent): void {
    if (!panning || e.pointerId !== panPointerId) return;
    const dx = e.clientX - lastPanX;
    const dy = e.clientY - lastPanY;
    lastPanX = e.clientX;
    lastPanY = e.clientY;

    world.position.set(world.position.x + dx, world.position.y + dy);
    emitCamera();
    e.stopPropagation();
  }

  function endPan(e: PointerEvent): void {
    if (!panning || e.pointerId !== panPointerId) return;
    panning = false;
    panPointerId = null;
    if (app.canvas.hasPointerCapture(e.pointerId)) {
      app.canvas.releasePointerCapture(e.pointerId);
    }
    app.canvas.style.cursor = spaceDown ? 'grab' : '';
    e.stopPropagation();
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    const rect = app.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Zoom toward cursor
    const zoomFactor = Math.exp(-e.deltaY * 0.0014);
    const oldZoom = world.scale.x;
    const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, oldZoom * zoomFactor));
    if (Math.abs(newZoom - oldZoom) < 1e-6) return;

    const worldBeforeX = (sx - world.position.x) / oldZoom;
    const worldBeforeY = (sy - world.position.y) / oldZoom;

    world.scale.set(newZoom);
    world.position.set(sx - worldBeforeX * newZoom, sy - worldBeforeY * newZoom);
    emitCamera();
  }

  function onAuxClick(e: MouseEvent): void {
    if (e.button === 1) {
      e.preventDefault();
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    drawGrid();
  });
  resizeObserver.observe(host);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  // Capture phase ensures Space+drag & middle-mouse pan preempt drawing tools cleanly
  app.canvas.addEventListener('pointerdown', onPointerDown, { capture: true });
  app.canvas.addEventListener('pointermove', onPointerMove, { capture: true });
  app.canvas.addEventListener('pointerup', endPan, { capture: true });
  app.canvas.addEventListener('pointercancel', endPan, { capture: true });
  app.canvas.addEventListener('wheel', onWheel, { passive: false });
  app.canvas.addEventListener('auxclick', onAuxClick);

  drawGrid();

  return {
    app,
    world,
    sceneLayer,
    previewLayer,
    overlayLayer,
    getCamera,
    setCamera,
    resetCamera,
    zoomBy,
    zoomToFit,
    toggleGrid,
    isGridVisible: () => gridVisible,
    screenToWorld,
    worldToScreen,
    isSpacePressed: () => spaceDown || panning,
    onCameraChange(listener) {
      cameraListeners.add(listener);
      return () => cameraListeners.delete(listener);
    },
    destroy() {
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      app.canvas.removeEventListener('pointerdown', onPointerDown, { capture: true });
      app.canvas.removeEventListener('pointermove', onPointerMove, { capture: true });
      app.canvas.removeEventListener('pointerup', endPan, { capture: true });
      app.canvas.removeEventListener('pointercancel', endPan, { capture: true });
      app.canvas.removeEventListener('wheel', onWheel);
      app.canvas.removeEventListener('auxclick', onAuxClick);
      app.destroy(true, { children: true });
    },
  };
}
