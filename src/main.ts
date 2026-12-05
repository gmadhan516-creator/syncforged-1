import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './style.css';
import { createCanvasApp } from './render/app.ts';
import { createSceneController } from './render/scene.ts';
import { createToolManager } from './tools/manager.ts';
import { createToolbar } from './ui/toolbar.ts';
import { createColorPalette } from './ui/palette.ts';
import { createNoteTextEditor } from './ui/text-editor.ts';
import { createUserNameController } from './ui/name-prompt.ts';
import { createStatusBar } from './ui/status-bar.ts';
import { createEmptyHint } from './ui/empty-hint.ts';
import { createProofPanel, type ProofPanelHandle } from './ui/proof-panel.ts';
import { createAwarenessController, type AwarenessController } from './sync/awareness.ts';
import { createUserList } from './ui/user-list.ts';
import { createRoomModal, type RoomModalHandle } from './ui/room-modal.ts';
import { createPropertiesPanel } from './ui/properties-panel.ts';
import { createLayersPanel } from './ui/layers-panel.ts';
import { createAdhocPanel, type AdhocPanelHandle } from './ui/adhocPanel.ts';
import { createSyncProvider, type SyncController } from './sync/provider.ts';
import { createAdhocProvider, type AdhocProvider } from './sync/adhocProvider.ts';
import { startBroadcastAdhoc } from './sync/transport/broadcast.ts';
import { mountWebRTCP2PPanel } from './sync/transport/webrtc.ts';
import { bindUndoShortcuts, undoController, type UndoController } from './doc/undo.ts';
import { doc, objects, order, localOrigin } from './doc/schema.ts';

async function bootstrap(): Promise<void> {
  const host = document.querySelector<HTMLDivElement>('#app');
  if (!host) throw new Error('#app mount element missing');

  const params = new URLSearchParams(window.location.search);
  const roomId = params.get('room')?.trim() || 'demo';

  const sync = createSyncProvider(roomId);
  const adhoc = createAdhocProvider(doc, sync.awareness);
  const canvasApp = await createCanvasApp(host);

  // Render from IndexedDB as soon as local persistence hydrates (never wait for network)
  await sync.whenLocalReady;

  const scene = createSceneController(canvasApp);
  scene.syncNow();

  const noteEditor = createNoteTextEditor(document.body, canvasApp, scene);
  const userController = createUserNameController(document.body);

  const toolManager = createToolManager({
    canvasApp,
    scene,
    initialColor: '#2563EB',
    getUserName: () => userController.getName(),
    openNoteEditor: (id) => noteEditor.open(id),
    closeNoteEditor: () => noteEditor.close(),
  });

  const toolbar = createToolbar(document.body, toolManager, undoController);
  createColorPalette(toolbar.element, toolManager);
  bindUndoShortcuts(undoController);
  createPropertiesPanel(document.body, toolManager, canvasApp, scene);
  createLayersPanel(document.body, toolManager);
  const statusBar = createStatusBar(document.body, canvasApp, scene, userController);
  statusBar.setManagedBySync(true);
  sync.onStatusChange((status) => {
    statusBar.setConnectionStatus(status);
    statusBar.setOfflineMode(sync.isManuallyOffline());
  });
  adhoc.onStateChange((state) => {
    statusBar.setAdhocInfo({
      active: state.mode !== 'offline',
      peerCount: state.connectedCount,
    });
  });
  statusBar.onToggleOffline((wantOffline) => {
    if (wantOffline) sync.goOffline();
    else sync.goOnline();
  });

  const proofPanel = createProofPanel(
    document.body,
    statusBar.getRightGroupElement(),
    canvasApp,
    scene,
    sync,
    () => userController.getName()
  );

  const awareness = createAwarenessController(
    sync.awareness,
    canvasApp,
    userController.getName(),
    scene
  );
  userController.onChange((name) => awareness.setLocalName(name));
  toolManager.onSelectionChange((ids) => awareness.setLocalSelection(ids));

  const roomModal = createRoomModal(document.body, roomId, sync.wsUrl);
  statusBar.onRoomClick(() => roomModal.open());

  const adhocPanel = createAdhocPanel(
    document.body,
    roomId,
    sync,
    adhoc,
    awareness,
    () => userController.getName()
  );
  statusBar.onAdhocClick(() => adhocPanel.toggle());
  mountWebRTCP2PPanel(adhocPanel.getP2PContainer(), adhoc, () => userController.getName());

  createUserList(document.body, statusBar.getRightGroupElement(), awareness, {
    roomId,
    onCopyInvite: (btn) => roomModal.copyInviteLink(btn),
    onManageRoom: () => roomModal.open(),
  });

  createEmptyHint(document.body, scene);

  (window as unknown as {
    __syncforge?: {
      doc: typeof doc;
      objects: typeof objects;
      order: typeof order;
      localOrigin: typeof localOrigin;
      sync: SyncController;
      adhoc: AdhocProvider;
      startBroadcastAdhoc: typeof startBroadcastAdhoc;
      awareness: AwarenessController;
      undo: UndoController;
      canvasApp: typeof canvasApp;
      scene: typeof scene;
      tools: typeof toolManager;
      noteEditor: typeof noteEditor;
      statusBar: typeof statusBar;
      roomModal: RoomModalHandle;
      adhocPanel: AdhocPanelHandle;
      proofPanel: ProofPanelHandle;
      userController: typeof userController;
    };
  }).__syncforge = {
    doc,
    objects,
    order,
    localOrigin,
    sync,
    adhoc,
    startBroadcastAdhoc,
    awareness,
    undo: undoController,
    canvasApp,
    scene,
    tools: toolManager,
    noteEditor,
    statusBar,
    roomModal,
    adhocPanel,
    proofPanel,
    userController,
  };
}

void bootstrap();
