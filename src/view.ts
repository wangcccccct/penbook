import {slidingSegments} from './segmented-control';
import {pageEyedropper} from './page-eyedropper';
import {markMenu} from './popup-motion';
import {androidPdfMemory,exceedsPdfBudget} from './android-pdf-budget.mjs';
import {ownerElement} from './owner-element';
import {clientClip,clipRect,viewportRect,visibleSheet} from './ruler-viewport';
import {anchorAt,isExplicitReadingOpen,readingEpoch,readingPosition,readingPositionsEnabled,rememberReadingPosition,resolveReadingPage,scrollOffset,type ReadingAnchor,type ReadingPen} from './reading-position';
import {desktopPageZoom,distance,limitZoom,midpoint,pageGapCompensation,paperPoint,previewOffset,touchpadZoom,wheelZoom,zoomAnchor,type ClientPoint,type ZoomAnchor} from './viewport-zoom';
import {errorText,t} from './i18n';
import {canLabelShape,reflectedLabelFrame,sanitizeShapeLabel,shapeLabelFrame,shapeLabelText,SHAPE_LABEL_LIMIT,type ShapeLabelFrame} from './shape-label';
import {PhotoPerspectiveDialog} from './photo-perspective-dialog';
import {checkedCrop,MAX_PHOTO_BYTES,photoDimensions,replacementPhotoFrame} from './photo-perspective';
import {rememberStickyStyle,stickyShape,stickySize,STICKY_SHAPES,type StickyShape,type StickyStyle} from './sticky-appearance';
import { mountDatedPlannerLinks } from './dated-planner-navigation';
import {DIAGRAM_SHAPES,diagramPorts,planQuickDiagram,type DiagramShape,type DiagramSide} from './quick-diagram';
import {addBend,changedBend,connectorBendAt,connectorHandles,connectorLayout,MAX_CONNECTOR_BENDS,connectorHit,connectorItemPath,connectorPath,connectorPort,foldedHandle,pointAtConnector,refreshConnector,refreshPageConnectors,remapConnector,snapConnector,validConnector,watchConnectorGeometry,type ConnectorEnd} from './connectors';
import {captureScribblePen,isScribblePen} from './scribble-capture';
import {ScribblePanel,type ScribbleInsertion} from './scribble-panel';
import {scribbleRoute,type ScribbleProvider,type ScribbleRoute} from './scribble-route';
import {localScribbleTargets,nearestScribbleCaret,scribbleFromScreen,scribblePlan,scribbleToScreen,type ScribbleTextHit} from './scribble-target';
import type {LiveInkPoint,LiveInkStroke} from './live-ink';
import {wrapTextRows} from './table';
import { CustomPaperGallery } from './custom-paper-gallery';
import { PageAudioPanel } from './page-audio-panel';
import { pageRecordings } from './page-audio-session';
import { SelectionPngDialog } from './selection-png-dialog';
import { paintSelectionPng } from './selection-png';
import { paperOnlyTemplate } from './paper-template-plan';
import { selectPdfPages } from './page-export-dialog';
import { exportPageSnapshots,listPageChoices,selectedPages } from './page-export-options';
import { detectScratch,type ScratchTrace } from './scratch-gesture';
import {externalScratchTrace,PendingExternalScratch,type ExternalScratchClassifier} from './external-scratch-host';
import { scratchBaseline, scratchTargetIds } from './scratch-target';
import {editableScratchText,scratchTextBaseline,scratchTextMatch} from './text-scratch';
import {coveredByTape} from './ink-concealment';
import {normalizedNib,type Nib} from './ink-nibs';
import {draftFromInkPreset,editInkPresets,quickInkPresets,INK_PRESET_LIMIT,type InkDraft,type InkPreset,type InkPresetEdit} from './ink-presets';
import {defaultLassoFilters,editableSelection,lassoKinds,lassoModeOf,lassoSelectAll,lassoSelection,rectangularPath,type LassoMode} from './lasso-options';
import {rulerInViewport,rulerEdgeOffset,mountRuler,latchRuler,projectRulerStroke,rulerGeometry,setRulerAngle,RulerStrokeLength,showRulerStrokeLength,type Ruler,type RulerLatch} from './ruler';
import {ruledGraphiteClearance} from './graphite';
import {corners,layoutSelection,movableUnits,movingEdges,snapOffset,targetEdges} from './selection-layout';
import { WritingZoom, type ZoomInput } from './writing-zoom';
import { appendInkPacket, appendRelease, inkPressure, observeInkContact, projectPoint, type InkContact } from './pen-input';
import {hasRoundPenContact} from './ballpoint-tap';
import { InkMetrics } from './ink-metrics';
import {unloaded} from './storage-v2/hooks';
import {findHitObject,indexPage,matchPage,normalizeQuery,type PageHit,type PageSearchIndex} from './search';
import {desktop,openMobileDocument,documentBackend,full,kind,readNotebook,type Store,type ByteSource} from './storage-v2/bridge';
import { FileView, WorkspaceLeaf, Platform, Notice, Menu, TFile, normalizePath, Setting, Scope } from 'obsidian';
import PenbookPlugin, { PAPERS } from './main';
import { Notebook, Page, Item, Point, Pen, Shape, Paper, InkProfile, Resource, DEFAULT_INK, uid, clone, newBook, newPage, parseBook, item, stroke, contains, localPoint, encode, decode } from './model';
import {usesRectHighlighter,rectangularHighlighterRings} from './rectangle-highlighter';
import { Renderer, usesMultiply } from './render';
import { PDFs } from './pdf';
import { copyPages } from './page-transfer';
import {planAdjacentDrop,pointInSheet,transferableBounds,transferableSelection} from './adjacent-transfer';
import { form, pickFile, localFile, confirmAction, sizeControl, popover, rememberAnchor, toolAnchor, dismissPopoverFor, editTable } from './dialogs';
import { type IconName, icon, pathIcon, dropdownIcon, PEN_ICONS, SHAPE_ICONS, ERASER_ICONS, LASER_ICON, TOOLBAR_ICONS,UI_ICONS, ICONS, SELECTION_ICONS, selectionSwatchInk, actionIcon } from './icons';
import { panelHeader, section, row, submenuRow, toggle, slider, cards, widthSlider } from './panels';
import {widthInMm} from './pen-width';
import { inkPalette } from './palette';
import { templatePicker } from './templates';
import { calculate } from './calculate';
import { BASIC_PEN_SHAPES, recognizeShape } from './auto-shape';
import {fitFreeShape} from './fit-shape';
import {selectionToolbarPlacement} from './selection-toolbar-position';
import {selectionHandleMark} from './selection-handle-appearance';
import {canEditContour,contourWorldNodes,moveContourNode} from './shape-contour';
import {axisResizable,resizeHandleAt,resizeHandles,selectedResizeFrame,selectedResizeCursor,resizeSelectionItem,resizedShapeWidth,type ResizeHandle} from './shape-resize';
import {moveHeldShape,startHeldShape} from './held-shape';
import {canFillShape,flipSelectedShapes,normalizedFillColor,ordinaryShapeType,replaceOrdinaryShape,isShapeType,SHAPE_TYPES,sameShapeFill,selectedLocalShapes,setShapeFill,shapeFillStyle,type FlipDirection,type ShapeFillStyle,type ShapeType} from './shape-style';
import { fontSelect } from './fonts';
import { itemSvg } from './svg-export';
import {pdfVectorMarkup} from './pdf-vector.mjs';
import {pageSvg,parseVectorMarkup,VectorInk} from './vector-ink';
import { BackgroundEraser } from './erase-background';
import { SnapshotStore, Snapshot, canReuseHistoryPages, historyWeight } from './history';
import { extendLaserTrail } from './laser';
import { SHORTCUTS, ShortcutAction, EDIT_ACTIONS, SELECTION_ACTIONS, shortcutAction, shortcutHint } from './shortcuts';
import { pageAtOffset } from './page-navigation';
import {IinkSelectionDialog,IinkSettingsDialog} from './iink-dialog';
import {AndroidInkSettingsDialog,AndroidInkTextDialog} from './android-ink-dialog';
import {androidInkClassifyGesture,androidGestureTrajectory,canUseAndroidInk} from './android-ink';
import {androidInkDevice,browserAndroidInkRuntime,loadAndroidInkPrefs} from './android-ink-device';
import {classifyExternalScratch,useExternalScratch,eligibleDevice,IinkIssue,snapshotSelectedInk,type IinkTask} from './iink-core';
import {browserIinkRuntime,iinkDevice,loadIinkPrefs} from './iink-device';
import {lockedTouchPan,normalizeToolbar,toolbarLayout,WRITING_TOOLS,type ToolbarPreferences} from './writing-toolbar';
import {WritingToolbarDialog} from './writing-toolbar-dialog';
import { SelectionClipboard, selectionClipboard, pasteItems } from './selection-clipboard';
import { importPdfPages } from './pdf-import';
import { cropPage, rotateCrop } from './page-crop';

export const VIEW_TYPE='penbook-view';
const AUTO_SHAPE_MOVE_THRESHOLD=8;
const ZOOM_ACTIONS=new Set<ShortcutAction>(['zoom-in','zoom-out','zoom-reset','fit']);
type Tool='pen'|'eraser'|'lasso'|'shape'|'text'|'sticky'|'link'|'table'|'hand'|'laser'|'tape';
const DEFAULT_TAPE_WIDTH=40,DEFAULT_TAPE_HEIGHT=12;
interface PageShell {page:Page;sheet:HTMLElement;index:number;attach:()=>Surface;surface?:Surface}
interface Surface {imageNotice?:HTMLDivElement;memoryNotice?:HTMLDivElement;backgroundResource?:Notebook['resources'][string];backgroundData?:unknown;refresh?:()=>void;textZoom?:number;page:Page;sheet:HTMLElement;bg:HTMLCanvasElement;pdfSvg:SVGSVGElement;ink:HTMLCanvasElement;vectorInk:VectorInk;highlightPreview?:HTMLCanvasElement;blendBackdrop?:Promise<HTMLCanvasElement>;blendPixels?:HTMLCanvasElement;usesInkBackdrop?:boolean;w:number;h:number;ui:HTMLCanvasElement;text:HTMLElement;epoch:number;visible?:boolean;backgroundReady?:boolean;controller?:AbortController;paintVersion?:number;images?:Map<string,HTMLImageElement>;}
interface SelectionFrame {cx:number;cy:number;w:number;h:number;angle:number;}
type ScratchRoute={id:string;classify?:ExternalScratchClassifier};
type ScratchAction={marks:Item[];text?:{item:Item;before:string|undefined;after:string}};
interface PageDrag {book:Notebook;ids:Set<string>;revision:number;moving:Item[];peers:Surface[];transferable:Item[];bounds?:ReturnType<typeof transferableBounds>;preview?:[number,number][];target?:Surface;last?:[number,number];release?:[number,number]}
interface Gesture {inkContact?:InkContact;penPreview?:Item;tapePreview?:Item;tapeReleased?:boolean;tableReleased?:boolean; connectorAnchor?:{item:Item;which:'from'|'to';hit?:[number,number]}; refreshWires?:()=>void;connectorDraw?:{end:ConnectorEnd;tap:boolean};connectorBend?:{item:Item;offset:number;index?:number;bends?:[number,number][]}; pageDrag?:PageDrag; scratch?:{book:Notebook;started:number;released?:number;zoom:number;before:ReadonlyMap<string,Item>;text?:ReturnType<typeof scratchTextBaseline>;route?:ScratchRoute}; lassoPath?:'free'|'rectangle';lassoMoved?:boolean;ruler?:RulerLatch;rulerLength?:RulerStrokeLength; snap?:{source:ReturnType<typeof movingEdges>;targets:ReturnType<typeof targetEdges>;grid:number};zoomInput?:ZoomInput;pointer:number;surface:Surface;tool:Tool;points:Point[];start:Point;last:Point;lastMoved?:number;holdPoint?:Point;snapped?:Item;holdShape?:NonNullable<ReturnType<typeof startHeldShape>>;holdMarker?:[number,number];heldShown?:Item;holdReleased?:boolean;edited?:boolean;erasedStrokes?:Set<string>;eraseOutlines?:Map<string,number[][]>;eraseSession?:string;eraseQueue?:{from:Point;to:Point}[];erasePending?:Promise<void>;ending?:Promise<void>;finalized?:boolean;mode?:'move'|'resize'|'rotate';resizeHandle?:ResizeHandle;contour?:{o:Item;origin:Item;node:number};original?:Item[];frame?:SelectionFrame;before?:Snapshot;}

export class PenbookView extends FileView {
  private writingZoom?:WritingZoom;
  book:Notebook=newBook();index=0;valid=false;raw='';
  root!:HTMLElement;toolbar!:HTMLElement;toolbarWrap!:HTMLElement;contextWrap!:HTMLElement;contextEl!:HTMLElement;sidebar!:HTMLElement;stage!:HTMLElement;pagesEl!:HTMLElement;footer!:HTMLElement;selectionBar!:HTMLElement;
  renderer=new Renderer(Platform.isAndroidApp);pdfs:PDFs;surfaces:Surface[]=[];
  tool:Tool='pen';pen:Pen='fountain';shape:Shape='rectangle';private ordinaryColor:string;width:number;
  private get usingHighlighterPalette(){return this.tool==='pen'&&this.pen==='highlighter';}
  get color():string{
    if(this.editingFavorite&&this.activePenFavorite)return this.activePenFavorite.draft.color;
    return this.usingHighlighterPalette?this.plugin.settings.highlighterPalette.color:this.ordinaryColor;
  }
  set color(value:string){
    if(this.editingFavorite&&this.activePenFavorite)this.activePenFavorite.draft.color=value;
    else if(this.usingHighlighterPalette)this.plugin.settings.highlighterPalette.color=value;
    else this.ordinaryColor=value;
  }eraserSize=22;
  zoom=0.8;private pageZoomLocked=false;layout:'single'|'continuous'|'spread'='continuous';reading=false;fingerInk=false;selection=new Set<string>();
  undoStack:Snapshot[]=[];redoStack:Snapshot[]=[];gesture?:Gesture;
  get clipboard(){return this.plugin.selectionClipboard;}
  set clipboard(value:SelectionClipboard|null){this.plugin.selectionClipboard=value;}
  touches=new Map<number,ClientPoint>();pinch?:{distance:number;zoom:number;anchor:ZoomAnchor};lastPen=0;
  private pageShells:PageShell[]=[];
  private activeShell?:PageShell;
  private shellMap=new Map<Page,PageShell>();
  private zoomDrag?:{zoom:number;anchor:ZoomAnchor;source:'wheel'|'pinch';origin:ClientPoint;start:ClientPoint;hostFactor?:number;gap:number;gapAxis:'x'|'y';gapSheets:{sheet:HTMLElement;offset:number}[]};
  private zoomFrame?:number;
  private zoomSettle?:number;
  renderEpoch=0;thumbEpoch=0;closed=false;sidebarQuery='';penButtons=new Map<Tool,HTMLButtonElement>();resizeObserver?:ResizeObserver;
  private saveTimer?:number;private dirty=false;private saving:Promise<void>=Promise.resolve();
  private wasActive=false;
  private readingNew=true;
  private didOpenReadingNotebook=false;
  private lastUsedReadingPen?:{draft:ReadingPen;epoch:number};
  private readingScrollQuiet=false;
  private readingResume?:{book:Notebook;file:TFile;epoch:number;mark:ReadingAnchor};
  private readingInteractionEpoch?:number;
  private readingRestoreFrame?:number;
  private readingSaveFrame?:number;
  private readingSaveTimer?:number;
  private readingSample?:{book:Notebook;file:TFile;epoch:number;mark:ReadingAnchor};
  private pageObservers:IntersectionObserver[]=[];private thumbObservers:IntersectionObserver[]=[];
  private toolbarLeft!:HTMLElement;private toolbarRight!:HTMLElement;private toolbarScrollWrap!:HTMLElement;private contextRow!:HTMLElement;private toolsObserver?:ResizeObserver;private statusBar?:HTMLElement;private historyEl!:HTMLElement;
  private initialAndroidSidebar?:HTMLElement;
  private laserTrail?:{surface:Surface;points:{point:Point;start:boolean}[];releasedAt?:number};private laserFrame?:number;
  private rulerLengthLabel?:HTMLElement;private rulerShown=false;private rulerSnap=true;private rulerPage?:{id:string;guide:Ruler};
  private rulerRefresh=new WeakMap<HTMLElement,()=>void>();
  private rulerAngleInput?:HTMLInputElement;
  private rulerSelection?:{guide:Ruler;page:Page;tool:Tool};
  private deleteRulerButton?:HTMLButtonElement;
  private activePenFavorite?:{id:string;draft:InkDraft;ordinary:Pick<InkDraft,'pen'|'width'>&{nib?:Nib}};
  private penNib?:Nib;
  private get lassoMode(){return lassoModeOf(this.plugin.settings.lassoMode);}
  private polygon?:{id:string;vertices:Point[]};
  private snapGrid=false;private snapObjects=false;
  private circleDraft=false;
  private connectorMode=false;
  private quickMode=false;
  private quickTarget?:{page:Page;id:string};
  private quickControls?:HTMLElement;
  private bendEdit?:{id:string;index?:number};
  private connectorStart?:{page:Page;end:ConnectorEnd};
  private contourEdit?:string;
  private selectionKey='';private selectionAngle=0;
  private shapeTimer?:number;private automaticShape=true;
  private hover?:{surface:Surface;point:Point};
  private inkHover?:HTMLCanvasElement;
  private inkHoverKey='';
  private inkHoverFrame?:number;
  private inkPointer?:{clientX:number;clientY:number;pressure?:number};
  private eraserCursorRects=new WeakMap<Surface,{x:number;y:number;w:number;h:number}>();
  private backgroundEraser=new BackgroundEraser();
  private snapshots=new SnapshotStore();
  private lastWritten?:string;
  private thumbsController?:AbortController;
  private repaintFrame?:number;
  private widthPreview?:{page:Page;width:number;targets:Set<Item>;valid:()=>boolean};
  private dismissWidthEditor?:(apply:boolean)=>void;
  private selectionToolsFrame?:number;
  private pageScrollFrame?:number;
  private previewFrame?:number;
  private previewWork?:()=>void;
  private inkMetrics?:InkMetrics;private metricsEl?:HTMLElement;private lastMetricsUpdate=0;
  toggleInkDiagnostics(){this.inkMetrics=this.inkMetrics?undefined:new InkMetrics();this.lastMetricsUpdate=0;this.drawFooter();}
  private sidebarIndexedBook?:Notebook;
  private sidebarPageIndex?:PageSearchIndex[];
  private sidebarStructure='';
  private sidebarElement?:HTMLElement;
  private thumbPainters=new Map<string,()=>void>();
  private pageCards=new Map<string,HTMLElement>();
  private sidebarPixels=new Map<string,HTMLCanvasElement>();
  private sidebarActiveId?:string;
  private thumbFrame?:number;
  private sidebarItems=new Map<string,{items:Item[];length:number}>();
  private pendingThumbs=new Set<string>();
  private uiTheme?:{root:HTMLElement;accent:string;background:string;muted:string};
  private laserMode:'dot'|'line'='line';private tapeStraight=true;private tapeColor='#e79757';private stickyColor='#fff2a8';private stickyShape:StickyShape='square';private recentSticky:StickyStyle[]=[];private sampleColor=false;private stopEyedropper?:()=>void;private previousTool:Tool='pen';
  private textStyle={fontSize:22,font:'sans-serif',bold:false,italic:false,align:'left' as CanvasTextAlign,lineHeight:1.4,pinned:false};
  private scribbleProvider?:ScribbleProvider;
  private scribblePanel?:ScribblePanel;
  private cancelScribbleCapture?:()=>void;
  private scribbleRequest?:AbortController;
  private inlineEditor?:{finish:(commit:boolean,handoff?:boolean)=>void;refresh:()=>void;scribble?:()=>void};private inlineEditingId?:string;
  private inlineClosedByPointer=-Infinity;
  constructor(leaf:WorkspaceLeaf,public plugin:PenbookPlugin){super(leaf);this.pdfs=new PDFs(Platform.isAndroidApp);this.ordinaryColor=plugin.settings.penColor;this.width=plugin.settings.penWidth;this.fingerInk=plugin.settings.fingerInk;this.scope=new Scope(this.app.scope);this.scope.register(null,null,e=>this.key(e)?false:undefined);}
  getViewType(){return VIEW_TYPE;}getDisplayText(){return this.file?.basename??'Penbook';}getIcon(){return 'pb-pen';}
  private store?:Store;
  private pageAudio?:PageAudioPanel;
  private sources:ByteSource[]=[];
  async saveForMigration(){await this.savePendingEdits();if(this.dirty)throw Error(t("未保存，迁移已取消"))}
  private async saveBeforeClosing(){
    do{await this.savePendingEdits(true);}while(this.valid&&this.file&&this.dirty);
    if(this.dirty)throw Error(t("保存失败，请保持笔记本打开并检查存储空间。"));
  }
  private notebookLoad=0;
  async onLoadFile(file:TFile){
    const epoch=++this.notebookLoad,path=file.path,here=()=>this.notebookLoad===epoch&&!this.closed&&file.path===path;
    this.clear();this.raw='';this.contentEl.setText(t("正在读取笔记本…"));
    try{
      let store:Store|null;
      if(desktop(this.app)){
        const format=await this.plugin.prepareNotebookOpen(this,file,here);
        if(!here())return;
        store=format==='v2'?await documentBackend(this.app).openDoc(full(this.app,path)):null;
      }else store=await openMobileDocument(this.app,path);
      if(!here()){await store?.close();return;}
      if(store){
        this.store=store;this.book=store.book;
        for(const p of this.book.pages){p.tags??=[];p.pdfText??='';p.ocr??='';p.spacing??=28;}
      }else{
        if(file.stat.size>48*1024*1024)throw Error(t("旧笔记本太大，无法在当前入口读取。请在桌面端从文件列表重新打开。"));
        const raw=await this.app.vault.read(file);
        if(!here())return;
        this.book=parseBook(raw);this.raw=raw;
      }
      this.valid=true;this.render();
    }catch(error){if(here()){this.valid=false;this.contentEl.setText(errorText(error));}}
  }
  getViewData(){if(!this.valid)return this.raw;if(!this.dirty&&!this.gesture&&this.raw)return this.raw;return JSON.stringify(this.book);}
  setViewData(data:string,clear:boolean){
    // Vault echoes our own saves; rebuilding here would discard an active text editor.
    if(!clear&&this.valid&&(data===this.lastWritten||data===this.raw&&!this.dirty&&!this.gesture))return;
    this.dismissWidthEditor?.(false);this.cancelScribble();this.inlineEditor?.finish(false);
    if(clear)this.clear();else{this.externalScratch?.cancel();this.closePageAudio();}this.raw=data;
    try{this.book=parseBook(data);this.valid=true;this.index=Math.min(this.index,this.book.pages.length-1);this.selection.clear();this.renderer.clear();void this.pdfs.clear();this.render();}
    catch(error){this.valid=false;this.contentEl.empty();this.contentEl.createDiv({cls:'pb-error',text:errorText(error)});}
  }
  clear(){this.stopEyedropper?.();this.dismissWidthEditor?.(false);this.resetReadingPosition();this.cancelScribble();this.externalScratch?.cancel();this.inlineEditor?.finish(false);this.closePageAudio();void this.run(()=>this.finishGesture(false));this.restoreOrdinaryPen();this.destroyWritingZoom();this.rulerShown=false;this.rulerPage=this.rulerSelection=undefined;this.releaseSurfaces();this.thumbsController?.abort();this.snapshots.clear();this.undoStack=[];this.redoStack=[];this.selection.clear();this.index=0;this.pageZoomLocked=false;this.valid=false;this.renderer.clear();void this.pdfs.clear();if(this.saveTimer)this.contentEl.win.clearTimeout(this.saveTimer);this.dirty=false;this.lastWritten=undefined;}
  async onOpen(){this.closed=false;this.contentEl.addClass('pb-view-content');
    this.wasActive=this.app.workspace.getActiveViewOfType(PenbookView)===this;
    this.registerEvent(this.app.workspace.on('active-leaf-change',leaf=>{const active=leaf?.view===this;if(!active){this.stopEyedropper?.();this.clearInkHover();this.clearRulerSelection();this.cancelTableDraft();if(this.wasActive)this.flushReadingPosition(true);this.cancelScribble();this.externalScratch?.cancel();this.closePageAudio();if(this.wasActive)void this.run(()=>this.savePendingEdits());}this.wasActive=active;if(active)this.queueReadingRestore();}));
    // Obsidian waits for quit Tasks; an async beforeunload callback alone cannot
    // keep the window alive until the vault write has completed.
    this.registerEvent(this.app.workspace.on('quit',tasks=>{
      this.flushReadingPosition();
      // Even a resolved task makes desktop Obsidian cancel its first close and show "Saving".
      if(this.valid&&(this.dirty||this.saveJobs||this.inlineEditor||this.gesture||this.dismissWidthEditor))
        tasks.add(()=>this.saveBeforeClosing());
    }));
    const doc=this.contentEl.ownerDocument,win=doc.defaultView;
    if(win)this.registerDomEvent(win,'blur',()=>{this.clearInkHover();this.cancelTableDraft();void this.run(()=>this.savePendingEdits());});
    this.registerDomEvent(doc,'visibilitychange',()=>{if(doc.hidden){this.clearInkHover();this.cancelTableDraft();this.flushReadingPosition(true);this.cancelScribble();this.externalScratch?.cancel();this.closePageAudio();void this.run(()=>this.savePendingEdits());}});
    this.registerEvent(this.app.workspace.on('css-change',()=>{this.uiTheme=undefined;this.queueInkHover();for(const s of this.surfaces)if(s.visible)this.paintUI(s);}));
    this.registerDomEvent(this.contentEl,'keydown',e=>this.key(e));
    this.registerDomEvent(this.contentEl,'paste',e=>void this.pasteEvent(e));
    this.registerDomEvent(this.contentEl,'dragover',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();this.root?.addClass('pb-drop');}});
    this.registerDomEvent(this.contentEl,'dragleave',()=>this.root?.removeClass('pb-drop'));
    this.registerDomEvent(this.contentEl,'drop',e=>{this.root?.removeClass('pb-drop');if(e.dataTransfer?.files.length){e.preventDefault();const files=Array.from(e.dataTransfer.files);void this.run(async()=>{for(const f of files)await this.importFile(f);});}});
    this.statusBar=doc.querySelector<HTMLElement>('.status-bar')??undefined;
    this.registerEvent(this.app.workspace.on('layout-change',()=>this.layoutFooter()));
    this.resizeObserver=new ResizeObserver(()=>{this.layoutFooter();if(this.zoom<=0)this.fit();this.layoutContextToolbar();this.updateToolbarEdges();this.queueSelectionTools();this.queuePageTracking();this.queueInkHover();});this.resizeObserver.observe(this.contentEl);if(this.statusBar)this.resizeObserver.observe(this.statusBar);
    this.register(()=>{this.resizeObserver?.disconnect();this.toolsObserver?.disconnect();});
  }
  async onClose(){this.stopEyedropper?.();await this.saveBeforeClosing();this.finishViewportZoom();this.flushReadingPosition();this.resetReadingPosition();this.notebookLoad++;this.cancelScribble();this.externalScratch?.cancel();this.closePageAudio();rememberAnchor(null);if(this.laserFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.laserFrame);this.laserFrame=undefined;this.laserTrail=undefined;this.destroyWritingZoom();this.releaseSurfaces();this.thumbsController?.abort();this.undoStack=[];this.redoStack=[];this.snapshots.clear();this.thumbPainters.clear();this.pageCards.clear();this.sidebarPixels.clear();this.sidebarItems.clear();this.pendingThumbs.clear();this.uiTheme=undefined;this.backgroundEraser.stop();this.closed=true;this.renderEpoch++;this.thumbEpoch++;this.pageObservers.forEach(o=>o.disconnect());this.thumbObservers.forEach(o=>o.disconnect());await this.pdfs.clear();await this.releaseNotebookStorage();this.renderer.clear();}
  async onUnloadFile(file:TFile){await this.saveBeforeClosing();this.finishViewportZoom();if(this.file===file)this.flushReadingPosition();this.resetReadingPosition();this.notebookLoad++;this.cancelScribble();this.externalScratch?.cancel();this.closePageAudio();this.destroyWritingZoom();this.releaseSurfaces();this.thumbsController?.abort();await this.pdfs.clear();await this.releaseNotebookStorage();this.clear();await super.onUnloadFile(file);}
  private async releaseNotebookStorage(){
    const store=this.store,sources=this.sources;this.store=undefined;this.sources=[];
    for(const result of await Promise.allSettled([store?.close(),...sources.map(src=>src.close?.())])){
      if(result.status==='rejected')console.error('Penbook temporary storage cleanup',result.reason);
    }
  }
  private autosave(){void this.flush().catch((e:unknown)=>console.error('Penbook autosave',e));}
  private async savePendingEdits(strict=false){this.dismissWidthEditor?.(true);this.inlineEditor?.finish(true);await this.finishGesture(true);await this.flush(strict);}
  private async run(fn:()=>void|Promise<void>){try{await fn();}catch(error){if(error instanceof Error&&['AbortError','RenderingCancelledException'].includes(error.name))return;console.error('Penbook',error);new Notice(t('Penbook：{0}',errorText(error)));}}
  private snapshot():Snapshot{return this.snapshots.capture(this.book);}
  private trimHistory(){while(this.undoStack.length>1&&(this.undoStack.length+this.redoStack.length>50||historyWeight([...this.undoStack,...this.redoStack])>64*1024*1024))this.undoStack.shift();while(this.redoStack.length>1&&(this.undoStack.length+this.redoStack.length>50||historyWeight([...this.undoStack,...this.redoStack])>64*1024*1024))this.redoStack.shift();}
  private push(before:Snapshot){this.undoStack.push(before);this.redoStack=[];this.trimHistory();}
  private selectionImageRevision=0;
  private tableDimensions={rows:3,columns:3};
  private tablePicker?:AbortController;
  private externalScratch?:PendingExternalScratch;
  private changed(before?:Snapshot){refreshPageConnectors(this.page.items,true);this.cancelScribble();this.externalScratch?.cancel();this.selectionImageRevision++;if(before)this.push(before);this.updateHistory();this.sidebarPageIndex=undefined;this.book.modified=new Date().toISOString();this.dirty=true;if(this.saveTimer)this.contentEl.win.clearTimeout(this.saveTimer);this.saveTimer=this.contentEl.win.setTimeout(()=>this.autosave(),650);this.updateSelectionBar();}
  private saveJobs=0;
  private async flush(strict=false){
    // Do not prepare a new V1 baseline while an older snapshot is still being written.
    // If that write fails, its original on-disk baseline must remain valid for a retry.
    while(this.saveJobs){
      try{await this.saving;}catch(error){if(strict)throw error;return;}
    }
    if(!this.valid||!this.dirty||!this.file)return;
    if(this.saveTimer)this.contentEl.win.clearTimeout(this.saveTimer);this.saveTimer=undefined;
    if(this.gesture){this.saveTimer=this.contentEl.win.setTimeout(()=>this.autosave(),650);return;}
    this.saveJobs++;try{
    if(this.store){const store=this.store;this.dirty=false;this.saving=this.saving.catch(()=>{}).then(async()=>{await store.save(store.capture())});try{await this.saving}catch(e){this.dirty=true;new Notice(t("笔记本未保存：")+errorText(e));throw e}return;}
    const file=this.file, previous=this.raw, data=this.getViewData();this.lastWritten=data;this.raw=data;this.dirty=false;
    this.saving=this.saving.catch(()=>{}).then(async()=>{await this.app.vault.process(file,current=>{if(current!==previous)throw Error(t("原件已被其他程序修改，没有覆盖"));return data});});
    try{await this.saving;}catch(error){this.raw=previous;this.dirty=true;new Notice(t("保存失败，请保持笔记本打开并检查存储空间。"));console.error(error);if(strict)throw error;}
    }finally{this.saveJobs--;}
  }
  get page(){const p=this.book.pages[this.index];if(p)this.store?.pin(p.id);return p;}
  async undo(){await this.stepHistory(false);}
  async redo(){await this.stepHistory(true);}
  private async stepHistory(redo:boolean){
    this.cancelTableDraft();this.dismissWidthEditor?.(true);await this.finishGesture(true);
    const from=redo?this.redoStack:this.undoStack,to=redo?this.undoStack:this.redoStack;
    const entry=from.pop();if(!entry)return;
    to.push(this.snapshot());this.trimHistory();
    const next=clone(entry),previous=this.book.pages;
    const sameBacking=this.surfaces.every(({page,backgroundResource,backgroundData})=>{
        const resource=page.background&&this.book.resources[page.background.resource];
        // V2 exposes 'data' as a range-backed getter: inspect identity without invoking it.
        return resource===backgroundResource&&Object.getOwnPropertyDescriptor(resource??{},'data')?.value===backgroundData;
      });
    const preserve=sameBacking&&this.valid&&!this.closed&&!!this.stage?.isConnected&&canReuseHistoryPages(previous,next.pages);
    Object.assign(this.book,next);if(this.store)next.pages.forEach(p=>this.store!.restore(p));
    this.index=Math.min(this.index,next.pages.length-1);this.selection.clear();
    if(preserve){
      // Retain the page DOM, raster/vector backgrounds and in-flight PDF work.
      // Rebind to the *new* model objects; a pending V2 save may still own the old ones.
      const byId=new Map(next.pages.map(page=>[page.id,page]));this.shellMap.clear();
      for(const shell of this.pageShells){
        const page=byId.get(shell.page.id)!;
        shell.page=page;this.shellMap.set(page,shell);if(shell.surface)shell.surface.page=page;
      }
      this.bendEdit=undefined;this.contourEdit=undefined;this.connectorStart=undefined;this.leaveQuickDiagram();
      this.cancelPolygon();this.inlineEditor?.finish(true,true);this.syncPageAudio();
    }
    this.changed();
    if(!preserve){if(!sameBacking){this.renderer.clear();void this.pdfs.clear();}this.render(true);return;}
    this.drawSidebar();this.drawContext();this.drawFooter();this.syncRuler();this.queueSelectionTools();
    for(const surface of this.surfaces)if(surface.visible)void this.run(()=>this.paint(surface));
  }
  navigate(delta:number){this.goTo(Math.max(0,Math.min(this.book.pages.length-1,this.index+delta)));}
  goToId(id:string){const i=this.book.pages.findIndex(p=>p.id===id);if(i>=0)this.goTo(i);}
  async goToSearchHit(hit:PageHit,query:string){
    this.readingInput();
    const book=this.book;
    this.inlineEditor?.finish(true);
    await this.finishGesture(true);
    if(!this.valid||this.closed||book!==this.book)return;
    const i=book.pages.findIndex(p=>p.id===hit.pageId);
    if(i<0)return;
    const page=book.pages[i];
    this.goTo(i,'instant',false);
    const surface=this.surfaces.find(s=>s.page.id===page.id);
    if(!surface)return;
    const old=this.root.querySelector('.pb-search-marker');old?.remove();
    const item=hit.kind==='item'?findHitObject(page,query):undefined;
    if(!item)return;
    const marker=surface.sheet.createDiv({cls:'pb-search-marker',attr:{'aria-hidden':'true'}});
    marker.setCssProps({
      '--pb-marker-left':`${item.x/page.width*100}%`,
      '--pb-marker-top':`${item.y/page.height*100}%`,
      '--pb-marker-width':`${item.w/page.width*100}%`,
      '--pb-marker-height':`${item.h/page.height*100}%`,
      '--pb-marker-angle':`${item.rotation||0}deg`,
    });
    const bounds=marker.getBoundingClientRect(),stage=this.stage.getBoundingClientRect();
    this.stage.scrollTo({left:this.stage.scrollLeft+(bounds.left+bounds.width/2)-(stage.left+stage.width/2),
      top:this.stage.scrollTop+(bounds.top+bounds.height/2)-(stage.top+stage.height/2),behavior:'instant'});
    this.contentEl.win.setTimeout(()=>marker.remove(),2300);
  }
  private goTo(i:number,behavior:ScrollBehavior='smooth',finish=true){this.readingInput();if(i!==this.index){this.cancelTableDraft();this.contourEdit=undefined;this.cancelScribble();this.externalScratch?.cancel();this.inlineEditor?.finish(true,true);this.closePageAudio();this.cancelPolygon();}if(finish)void this.run(()=>this.finishGesture(true));if(i!==this.index)this.destroyWritingZoom();this.index=i;this.selection.clear();if(this.layout==='continuous'){this.finishViewportZoom();this.shellMap.get(this.page)?.attach();this.syncRuler();this.syncPageShellHighlight();this.shellMap.get(this.page)?.sheet.scrollIntoView({block:'start',inline:'start',behavior});this.drawSidebar();this.drawFooter();this.updateSelectionBar();}else this.render();this.queueReadingSave();}
  render(preserveScroll=false){if(!this.valid||this.closed)return;this.stopEyedropper?.();this.dismissWidthEditor?.(true);this.prepareReadingRestore();this.cancelScribble();this.inlineEditor?.finish(true,true);this.syncPageAudio();const audio=this.pageAudio?.el;this.destroyWritingZoom();const scroll=preserveScroll&&this.stage?{left:this.stage.scrollLeft,top:this.stage.scrollTop}:undefined,hidden=this.root?.hasClass('pb-sidebar-hidden')??false,immersive=this.root?.hasClass('pb-immersive')??false;this.releaseSurfaces();this.renderEpoch++;this.contentEl.empty();this.surfaces=[];this.root=this.contentEl.createDiv('pb-root');this.root.toggleClass('pb-sidebar-hidden',hidden);this.root.toggleClass('pb-immersive',immersive);this.root.toggleClass('pb-left',this.plugin.settings.leftHanded);this.root.toggleClass('pb-bottom',this.plugin.settings.toolbarBottom);this.root.tabIndex=0;
    this.toolbarWrap=this.root.createDiv('pb-toolbar-row');this.toolbarWrap.setAttribute('role','toolbar');this.toolbarWrap.setAttribute('aria-label',t("笔记本工具栏"));
    this.toolbarLeft=this.toolbarWrap.createDiv('pb-toolbar pb-toolbar-fixed');
    this.toolbarScrollWrap=this.toolbarWrap.createDiv('pb-toolbar-wrap pb-toolbar-center');this.toolbar=this.toolbarScrollWrap.createDiv('pb-toolbar');this.toolbar.setAttribute('role','toolbar');this.toolbar.setAttribute('aria-label',t("书写工具，左右滑动查看更多"));
    this.toolbarRight=this.toolbarWrap.createDiv('pb-toolbar pb-toolbar-fixed');
    this.toolbar.addEventListener('scroll',()=>this.updateToolbarEdges(),{passive:true});
    this.toolbar.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&this.toolbar.scrollWidth>this.toolbar.clientWidth){e.preventDefault();this.toolbar.scrollLeft+=e.deltaY;}},{passive:false});
    this.toolsObserver?.disconnect();
    const workspace=this.root.createDiv('pb-workspace');this.sidebar=workspace.createDiv('pb-sidebar');
    const frame=workspace.createDiv('pb-stage-frame');this.contextRow=frame.createDiv('pb-context-row');this.historyEl=this.contextRow.createDiv('pb-history pb-tool-context');
    this.contextWrap=this.contextRow.createDiv('pb-toolbar-wrap pb-context-wrap');this.contextEl=this.contextWrap.createDiv('pb-tool-context');this.contextEl.setAttribute('role','toolbar');this.contextEl.setAttribute('aria-label',t("当前工具设置"));
    this.contextEl.addEventListener('scroll',()=>this.updateToolbarEdges(),{passive:true});this.contextEl.addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)&&this.contextEl.scrollWidth>this.contextEl.clientWidth){e.preventDefault();this.contextEl.scrollLeft+=e.deltaY;}},{passive:false});
    this.stage=frame.createDiv('pb-stage');this.pagesEl=this.stage.createDiv('pb-pages');this.footer=this.root.createDiv('pb-footer');
    this.drawToolbar();if(audio)this.root.appendChild(audio);
    const tools=this.contextRow,syncToolExtent=()=>frame.style.setProperty('--pb-tool-extent',tools.offsetHeight+'px');
    syncToolExtent();this.toolsObserver=new ResizeObserver(()=>{this.layoutContextToolbar();syncToolExtent();});this.toolsObserver.observe(tools);
    const inkHoverClip=workspace.createDiv({cls:'pb-ink-hover-clip',attr:{'aria-hidden':'true'}});
    this.inkHover=inkHoverClip.createEl('canvas',{cls:'pb-ink-hover'});
    this.inkHover.width=this.inkHover.height=1;this.inkHover.hidden=true;this.inkHoverKey='';
    this.stage.addEventListener('pointermove',e=>{
      if(this.gesture)return;
      if(e.pointerType==='touch'){this.clearInkHover();return;}
      this.inkPointer={clientX:e.clientX,clientY:e.clientY,pressure:e.pressure};this.queueInkHover();
    },{capture:true,passive:true});
    this.stage.addEventListener('pointerdown',()=>this.clearInkHover(),{capture:true,passive:true});
    this.stage.addEventListener('pointercancel',()=>this.clearInkHover(),{capture:true,passive:true});
    this.stage.addEventListener('pointerleave',()=>this.clearInkHover(),{passive:true});
    this.stage.addEventListener('scroll',()=>{this.queueInkHover();this.queueReadingSave();this.queueSelectionTools();this.refreshPageDrop();this.queuePageTracking();const s=this.surfaces.find(s=>s.page===this.page);if(s&&this.selection.size)this.paintUI(s,undefined,this.gesture?.tool==='lasso'&&!this.gesture.mode?this.gesture.points:undefined);},{passive:true});
    this.root.addEventListener('pointerdown',event=>{
      if(!this.rulerSelection)return;
      const hit=event.target;
      if(hit&&'closest' in hit&&(hit as Element).closest('.pb-ruler,.pb-zoom-ruler,[data-pb-ruler-control]'))return;
      this.clearRulerSelection();
    },{passive:true,capture:true});
    this.stage.addEventListener('pointerdown',()=>this.readingInput(),{passive:true,capture:true});
    this.stage.addEventListener('wheel',e=>{
      this.readingInput();
      if(!this.gesture&&(!this.inkPointer||this.inkPointer.clientX!==e.clientX||this.inkPointer.clientY!==e.clientY)){
        this.inkPointer={clientX:e.clientX,clientY:e.clientY};this.queueInkHover();
      }
    },{passive:true,capture:true});
    this.root.addEventListener('keydown',e=>{if(['PageUp','PageDown','Home','End','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))this.readingInput();},{capture:true});
    this.initialAndroidSidebar=undefined;
    if(Platform.isAndroidApp&&this.store){this.initialAndroidSidebar=this.sidebar;this.drawPages();}
    else if(Platform.isMobileApp&&this.store){this.drawPages();this.drawSidebar();}
    else{this.drawSidebar();this.drawPages();}
    this.drawFooter();this.updateSelectionBar();this.layoutFooter();
    this.queueReadingRestore();
    this.stage.addEventListener('wheel',e=>this.viewportWheel(e),{passive:false});if(scroll)this.contentEl.win.requestAnimationFrame(()=>{if(this.stage?.isConnected){this.stage.scrollLeft=scroll.left;this.stage.scrollTop=scroll.top;}});
  }
  private button(parent:HTMLElement,label:string,title:string,fn:()=>void|Promise<void>,active=false){const action=SHORTCUTS.find(([,name])=>name===title||name===`${title}工具`),display=t(title),hint=action&&shortcutHint(action[0]);const b=parent.createEl('button',{cls:'pb-button',attr:{title:hint?t('{0}（{1}）',display,hint):display,'aria-label':display}});if(label)icon(b,actionIcon(title));b.toggleClass('is-active',active);b.setAttribute('aria-pressed',String(active));b.onclick=()=>{if(dismissPopoverFor(b))return;b.focus({preventScroll:true});rememberAnchor(b);void this.run(fn);};return b;}
  private select<T extends string>(parent:HTMLElement,values:Record<T,string>,value:T,fn:(v:T)=>void){const s=parent.createEl('select');for(const [v,text]of Object.entries(values))s.createEl('option',{text:String(text),value:v});s.value=value;s.onchange=()=>fn(s.value as T);return s;}
  private drawToolbar(){
    const scroll=this.toolbar.scrollLeft;this.toolbar.empty();this.toolbarLeft.empty();this.toolbarRight.empty();this.historyEl.empty();this.penButtons.clear();
    this.button(this.toolbarLeft,'☰','显示或隐藏页面列表',()=>{this.root.toggleClass('pb-sidebar-hidden',!this.root.hasClass('pb-sidebar-hidden'));this.drawSidebar();this.drawToolbar();},!this.root.hasClass('pb-sidebar-hidden')&&!this.root.hasClass('pb-immersive'));
    this.button(this.toolbarLeft,t("搜索"),'搜索页面与内容',()=>{this.root.removeClass('pb-sidebar-hidden');this.root.removeClass('pb-immersive');this.sidebarTab='pages';this.sidebarSearchOpen=true;this.drawSidebar();this.drawToolbar();this.sidebar.querySelector('input')?.focus();});
    this.button(this.toolbarLeft,'⛶','沉浸模式',()=>{this.root.toggleClass('pb-immersive',!this.root.hasClass('pb-immersive'));this.drawSidebar();this.drawToolbar();},this.root.hasClass('pb-immersive'));
    const layout=toolbarLayout(normalizeToolbar(this.plugin.settings.writingToolbar),this.tool);
    for(const tool of layout){
      const name=WRITING_TOOLS.find(([id])=>id===tool)![1];
      if(tool==='image'){const b=this.button(this.toolbar,'',name,async()=>{const f=await localFile('image/png,image/jpeg,image/webp,image/gif');if(f)await this.importFile(f);});icon(b,'image');b.dataset.pbWritingTool=tool;continue;}
      if(tool==='reading'){const b=this.button(this.toolbar,'',name,()=>{void this.run(()=>this.finishGesture(true));this.inlineEditor?.finish(true,true);this.reading=!this.reading;this.drawPages();this.drawToolbar();},this.reading);icon(b,'read');b.dataset.pbWritingTool=tool;continue;}
      const b=this.button(this.toolbar,tool==='laser'||tool==='tape'?'':name,name,()=>{
        if(this.tool!==tool){this.setTool(tool);return;}
        if(tool==='pen')this.penPanel(b);else if(tool==='eraser')this.eraserPanel(b);else if(tool==='laser')this.laserPanel(b);else if(tool==='shape')this.shapePanel(b);else if(tool==='tape')this.tapePanel(b);else this.setTool(tool);
      },this.tool===tool);
      if(tool==='laser')pathIcon(b,LASER_ICON,22);else if(tool==='tape')pathIcon(b,UI_ICONS.tape,22);
      b.dataset.pbWritingTool=tool;this.penButtons.set(tool,b);
      if(tool==='lasso'&&layout[0]==='lasso')this.toolbar.createDiv('pb-separator');
    }
    this.button(this.historyEl,'↶','撤销（Ctrl/Cmd+Z）',()=>this.undo());this.button(this.historyEl,'↷','重做（Ctrl/Cmd+Shift+Z）',()=>this.redo());this.updateHistory();
    this.button(this.toolbarRight,'＋','插入页面',()=>this.addPage());this.button(this.toolbarRight,t("导出"),'导出 PDF、PNG、SVG 或 Markdown 索引',()=>this.exportMenu());
    this.button(this.toolbarRight,'⋯','笔记本与页面选项',()=>this.moreMenu()).dataset.pbNotebookOptions='';
    this.drawContext();
    this.contentEl.win.requestAnimationFrame(()=>{if(!this.toolbar.isConnected)return;this.toolbar.scrollLeft=scroll;this.updateToolbarEdges();});
  }
  private applyWritingToolbar(settings:ToolbarPreferences){
    if(this.closed)return;
    this.plugin.settings.writingToolbar=settings;this.drawToolbar();
    this.toolbarRight.querySelector<HTMLElement>('[data-pb-notebook-options]')?.focus({preventScroll:true});
    void this.run(()=>this.plugin.saveSettings());
  }
  private layoutContextToolbar(){
    const row=this.contextRow;
    if(!Platform.isMobileApp||!row?.isConnected)return;
    const hasContext=this.contextEl.childElementCount>0&&!this.contextWrap.hasClass('pb-context-hidden');
    const stacked=hasContext&&(Platform.isPhone||row.clientWidth<=720);
    if(row.hasClass('pb-context-stacked')===stacked)return;
    const active=row.ownerDocument.activeElement;
    const focus=this.historyEl.contains(active)?active as HTMLElement:null;
    row.toggleClass('pb-context-stacked',stacked);
    // Keep the focus order the same as the displayed lines; don't detach the scrolling strip.
    if(stacked)row.appendChild(this.historyEl);
    else row.insertBefore(this.historyEl,this.contextWrap);
    focus?.focus({preventScroll:true});
  }
  private updateToolbarEdges(){for(const[strip,wrap]of[[this.toolbar,this.toolbarScrollWrap],[this.contextEl,this.contextWrap]]){if(!strip?.isConnected||!wrap)continue;const max=strip.scrollWidth-strip.clientWidth;wrap.toggleClass('pb-overflow-left',strip.scrollLeft>1);wrap.toggleClass('pb-overflow-right',max-strip.scrollLeft>1);}}
  private updateHistory(){const buttons=this.historyEl?.querySelectorAll('button');if(buttons?.length===2){buttons[0].disabled=!this.undoStack.length;buttons[1].disabled=!this.redoStack.length;}}
  private motionMenu(){let marker:HTMLElement|undefined;const menu=markMenu(new Menu(),()=>marker);
    this.bindMenuMarker=(label:HTMLElement)=>{marker=label;};return menu;}
  private bindMenuMarker?:(label:HTMLElement)=>void;
  private menuCaption(title:string){
    const fragment=this.contentEl.ownerDocument.createDocumentFragment();
    const label=this.contentEl.ownerDocument.createElement('span');label.className='pb-menu-caption';this.bindMenuMarker?.(label);this.bindMenuMarker=undefined;
    label.textContent=t(title);fragment.appendChild(label);return fragment;
  }
  private showMenu(menu:Menu){const anchor=toolAnchor()??this.toolbarRight;const r=anchor.getBoundingClientRect();menu.showAtPosition({x:r.left,y:this.plugin.settings.toolbarBottom?r.top:r.bottom});}
  private destroyWritingZoom(){
    this.writingZoom?.destroy();this.writingZoom=undefined;
  }
  private toggleWritingZoom(){
    if(this.gesture)return;
    if(this.writingZoom){this.destroyWritingZoom();this.drawContext();return;}
    if(this.tool!=='pen'||this.reading)return;
    const surface=this.surfaces.find(s=>s.page.id===this.page.id);
    if(!surface)return;
    if(!surface.visible)surface.sheet.scrollIntoView({block:'nearest',behavior:'instant'});
    const hovered=this.hover?.surface===surface?this.hover.point:undefined;
    const center=hovered??[surface.page.width*.25,surface.page.height*.13];
    const lens=this.writingZoom=new WritingZoom(this.root,surface.page.id,center[0],center[1],this.renderer,{
      currentStroke:()=>!!this.gesture,
      fingerWrites:()=>this.fingerInk&&Date.now()-this.lastPen>=700,
      down:(event,input)=>{const s=this.surfaces.find(v=>v.page.id===lens.pageId&&v.visible);if(s&&!this.sampleColor&&this.tool==='pen'&&!this.reading)this.pointerDown(event,s,input);},
      move:event=>{const g=this.gesture;if(g?.zoomInput)this.pointerMove(event,g.surface);},
      up:event=>this.pointerUp(event),
      cancel:event=>this.pointerCancel(event),
      close:()=>this.toggleWritingZoom(),
      pickRuler:guide=>{const s=this.surfaces.find(v=>v.page.id===lens.pageId);if(s)this.pickRuler(s,guide);},
      moveRuler:guide=>{const s=this.surfaces.find(v=>v.page.id===lens.pageId);if(s&&guide===this.activeRuler(s))this.rulerRefresh.get(s.sheet)?.();},
      lines:{initial:this.plugin.settings.writingLines,save:value=>{this.plugin.settings.writingLines=value;void this.run(()=>this.plugin.saveSettings());}},
    });
    lens.attach(surface);lens.setRuler(this.activeRuler(surface));lens.setRulerSelected(this.isRulerSelected());this.drawContext();
  }
  private syncBallpointIcon(){
    const ballpoint=this.pen==='ballpoint',path=ballpoint?PEN_ICONS.ballpoint:PEN_ICONS.fountain;
    const top=this.penButtons.get('pen');
    top?.querySelector('svg path')?.setAttribute('d',path);
    if(top){
      const label=ballpoint?this.penLabel(this.pen,this.currentNib):t("钢笔");
      top.setAttribute('aria-label',label);top.title=t('{0}（{1}）',label,shortcutHint('pen'));
    }
    this.contextEl?.querySelector('[data-pb-ordinary-pen] svg path')?.setAttribute('d',path);
  }
  private drawContext(){
    this.queueInkHover();
    this.syncBallpointIcon();
    const lasso=this.penButtons.get('lasso');if(lasso)this.updateLassoToolbarButton(lasso);
    if(this.writingZoom&&(this.tool!=='pen'||this.reading))this.destroyWritingZoom();
    this.root?.toggleClass('pb-lasso',this.tool==='lasso');
    if(!this.contextEl)return;const scroll=this.contextEl.scrollLeft;this.contextEl.empty();this.deleteRulerButton=undefined;this.contextRow.toggleClass('pb-context-row-hidden',this.tool==='laser');this.contextWrap.toggleClass('pb-context-hidden',this.reading||this.tool==='hand'||this.tool==='laser');
    const separator=()=>this.contextEl.createDiv('pb-separator');
    const control=(title:string,path:string,active:boolean,fn:(button:HTMLButtonElement)=>void)=>{const b=this.button(this.contextEl,'',title,()=>fn(b),active);pathIcon(b,path,24);return b;};
    if(this.tool==='pen'||this.tool==='tape'){
      if(this.tool==='pen')control(t("放大书写"),ICONS.writingZoom,!!this.writingZoom,()=>this.toggleWritingZoom());
      for(const[p,name]of[['fountain',t("笔")],['pencil',t("标准型铅笔")],['highlighter',t("荧光笔")]]as[Pen,string][]){const active=this.tool==='pen'&&(p==='fountain'?['fountain','ballpoint','brush'].includes(this.pen):this.pen===p);const b=control(name,p==='fountain'&&this.pen==='ballpoint'?PEN_ICONS.ballpoint:PEN_ICONS[p],active,b=>{if(active)this.penPanel(b);else{void this.run(async()=>{if(await this.choosePenNib(p))this.setTool('pen');});}});if(p==='fountain')b.dataset.pbOrdinaryPen='';}
      control(t("胶带"),UI_ICONS.tape,this.tool==='tape',b=>{if(this.tool==='tape')this.tapePanel(b);else this.setTool('tape');});control(t("绘制并对齐 · Auto Shape"),SHAPE_ICONS.auto,false,()=>{this.automaticShape=true;this.setTool('shape');});separator();
    }else if(this.tool==='shape'){
      control(t("Auto Shape · 自动识别手绘图形"),SHAPE_ICONS.auto,this.automaticShape&&!this.connectorMode&&!this.quickMode,()=>{this.leaveQuickDiagram();this.connectorMode=false;this.connectorStart=undefined;this.automaticShape=true;this.drawContext();});separator();
      control(t("图形设置"),UI_ICONS.tune,false,b=>this.shapePanel(b));
      control(t("连接图形 · 从边缘拖到边缘，或依次点两个边缘"),SHAPE_ICONS.line,this.connectorMode,()=>{
        this.leaveQuickDiagram();this.connectorMode=!this.connectorMode;this.connectorStart=undefined;this.drawContext();this.repaint();
      });

      control(t("快速连接图形 · 选图形，再从边点新建"),ICONS.link,this.quickMode,()=>{
        if(this.quickMode)this.leaveQuickDiagram();else{this.quickMode=true;this.connectorMode=false;this.connectorStart=undefined;}
        this.drawContext();this.repaint();
      });
      for(const[s,name]of[['line',t("直线")],['arrow',t("箭头")],['rectangle',t("矩形")],['ellipse',t("椭圆")],['triangle',t("三角形")],['diamond',t("菱形")],['rounded',t("圆角矩形")]]as const){
        if(s==='ellipse')control(t("正圆"),SHAPE_ICONS.ellipse,!this.quickMode&&!this.connectorMode&&!this.automaticShape&&this.shape==='ellipse'&&this.circleDraft,()=>{this.leaveQuickDiagram();this.connectorMode=false;this.connectorStart=undefined;this.automaticShape=false;this.shape='ellipse';this.circleDraft=true;this.drawContext();});
        const glyph=s==='ellipse'?'M128 48a108 80 0 1 0 0 160 108 80 0 1 0 0-160Zm0 16a92 64 0 1 1 0 128 92 64 0 1 1 0-128Z':SHAPE_ICONS[s];
        control(name,glyph,!this.quickMode&&!this.connectorMode&&!this.automaticShape&&this.shape===s&&!this.circleDraft,()=>{this.leaveQuickDiagram();this.connectorMode=false;this.connectorStart=undefined;this.automaticShape=false;this.shape=s;this.circleDraft=false;this.drawContext();});
      }separator();
    }else if(this.tool==='eraser'){
      const type=control(t("橡皮擦类型"),ERASER_ICONS[this.plugin.settings.eraser],false,b=>this.eraserTypes(b));dropdownIcon(type);
      for(const radius of[8,22,45]){const b=this.button(this.contextEl,'',t("橡皮擦半径 {0}",radius),()=>{this.eraserSize=radius;this.drawContext();},this.eraserSize===radius);b.addClass('pb-eraser-size');const circle=b.createDiv('pb-eraser-disc');circle.style.width=circle.style.height=`${Math.min(36,radius*.75+8)}px`;}
      sizeControl(this.contextEl,t("橡皮擦半径"),this.eraserSize,2,70,1,'circle',n=>this.eraserSize=n);separator();control(t("橡皮擦设置"),UI_ICONS.tune,false,b=>this.eraserPanel(b));
    }else if(this.tool==='table'){
      const {rows,columns}=this.tableDimensions,title=t("{0} 行 × {1} 列",rows,columns);
      const b=this.button(this.contextEl,'',title,()=>this.chooseTableSize(b));
      b.removeAttribute('aria-pressed');b.setAttribute('aria-haspopup','dialog');b.dataset.pbTableSize='';
      b.createSpan({text:rows+'×'+columns});dropdownIcon(b);separator();
    }else if(this.tool==='lasso'){
      this.drawLassoControls(this.contextEl);
      if(this.polygon?.vertices.length){
        control(t("闭合多边形套索"),UI_ICONS.check,false,()=>this.finishPolygon());
        control(t("取消多边形套索"),UI_ICONS.close,false,()=>{this.cancelPolygon();this.drawContext();});
      }
    }
    else if(this.tool==='text')this.textContext(control,separator);
    if(this.tool==='pen'||this.tool==='shape'){
      const rulerToggle=control(t("显示或隐藏标尺"),TOOLBAR_ICONS.ruler,this.rulerShown,()=>this.toggleRuler());
      rulerToggle.dataset.pbRulerControl='toggle';
      this.rulerAngleInput=undefined;
      if(this.rulerShown){
        const snap=control(t("启用或停用标尺双边吸附"),SELECTION_ICONS.snap,this.rulerSnap,()=>{this.rulerSnap=!this.rulerSnap;this.drawContext();});
        snap.dataset.pbRulerControl='snap';
        const remove=control(t("移除当前标尺"),ICONS.delete,false,()=>{
          if(!this.isRulerSelected()||this.gesture)return;
          this.removeRuler();
          this.contextEl.querySelector<HTMLButtonElement>('[data-pb-ruler-control="toggle"]')?.focus({preventScroll:true});
        });
        remove.addClass('pb-ruler-delete');remove.dataset.pbRulerControl='delete';remove.removeAttribute('aria-pressed');
        this.deleteRulerButton=remove;remove.hidden=!this.isRulerSelected();
        const label=this.contextEl.createEl('label',{cls:'pb-ruler-angle',attr:{'data-pb-ruler-control':'angle'}});
        const angle=this.rulerAngleInput=label.createEl('input',{attr:{type:'number',step:'any','aria-label':t("标尺角度（度）")}});
        label.createSpan({text:'°'});
        const surface=this.surfaces.find(s=>s.page.id===this.rulerPage?.id),guide=surface?this.activeRuler(surface):undefined;
        const current=guide?rulerGeometry(guide):undefined;angle.value=current?String(Math.round(current.degrees*1000)/1000):'';
        angle.addEventListener('change',()=>{
          if(!guide||!surface||this.gesture||!setRulerAngle(guide,angle.valueAsNumber,surface.page.width,surface.page.height)){
            angle.value=guide?String(Math.round((rulerGeometry(guide)?.degrees??0)*1000)/1000):'';
            new Notice(t("请输入有效角度，标尺须放得进页面。"));return;
          }
          this.rulerRefresh.get(surface.sheet)?.();
        });
        angle.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();angle.blur();}});
      }
      if(this.tool==='pen')this.drawQuickInkFavorites(this.contextEl);
      const widthPresets=this.usingHighlighterPalette?[4.5,9,18]:[1.5,3,6];
      for(const w of widthPresets){const b=this.button(this.contextEl,'',t("笔宽 {0}",widthInMm(w)),()=>{this.width=w;this.drawContext();},Math.abs(this.width-w)<.1);b.addClass('pb-width-sample');const sample=b.createSpan();sample.style.height=`${w}px`;}
      control(t("笔宽与笔画类型"),UI_ICONS.tune,false,b=>this.widthPanel(b));separator();
    }
    if(this.tool==='sticky'){
      for(const [shape,name] of Object.entries(STICKY_SHAPES)){
        const current=stickyShape(shape);const b=this.button(this.contextEl,'',t('便签外形：{0}',t(name)),()=>{this.stickyShape=current;this.drawContext();},this.stickyShape===current);
        b.addClass('pb-sticky-shape');pathIcon(b,TOOLBAR_ICONS.sticky[current],22,24);
      }
      if(this.recentSticky.length){
        const recent=this.button(this.contextEl,'','本次会话中最近使用的便签样式',()=>popover(recent,(panel,close)=>{
          panelHeader(panel,t("本次会话的便签样式"),close);
          for(const style of this.recentSticky)row(panel,`${t(STICKY_SHAPES[style.shape])} · ${style.color}`,()=>{this.stickyShape=style.shape;this.stickyColor=style.color;close();this.drawContext();});
        }));
        recent.addClass('pb-sticky-shape');pathIcon(recent,TOOLBAR_ICONS.recent,22);
      }
      for(const color of['#ffa9b4','#ffd0a0','#fff2a8','#b1ef92','#a6e9e7','#cbe1ff','#e7cef4','#f4c7e4','#e2e0d8','#ffffff']){const active=this.stickyColor===color;const b=this.button(this.contextEl,'',t("便签颜色 {0}",color),()=>{this.stickyColor=color;this.drawContext();},active);b.addClass('pb-color-swatch','pb-sticky-swatch');b.style.background=color;b.toggleClass('pb-color-selected',active);}
    }else if(['pen','shape','text','link','table','tape'].includes(this.tool)){
      const selected=this.tool==='tape'?this.tapeColor:this.color;
      const current=this.button(this.contextEl,'',this.usingHighlighterPalette?'荧光笔颜色':this.tool==='link'?'链接文字颜色':'笔颜色',()=>this.colorPanel(current));current.addClass('pb-current-color');current.style.background=selected;current.style.color=this.contrast(selected);dropdownIcon(current);
      const presets=this.usingHighlighterPalette?this.plugin.settings.highlighterPalette.presets:this.plugin.settings.presetColors;
      for(const color of presets.slice(0,8)){const active=color.toLowerCase()===selected.toLowerCase();const b=this.button(this.contextEl,'',t(this.usingHighlighterPalette?"荧光笔颜色 {0}":"墨水颜色 {0}",color),()=>{this.chooseColor(color);this.drawContext();},active);b.addClass('pb-color-swatch');b.style.background=color;b.toggleClass('pb-color-selected',active);}
      const add=this.button(this.contextEl,'',this.usingHighlighterPalette?'添加常用荧光笔颜色':'添加常用墨水颜色',()=>this.colorPanel(add));icon(add,'plus');add.addClass('pb-add-color');
    }
    if(this.selectionBar?.parentElement!==this.root){
      this.selectionBar=this.root.createDiv({cls:'pb-selection-actions pb-selection-float',attr:{role:'toolbar','aria-label':t("选中对象操作")}});
      this.selectionBar.addEventListener('keydown',e=>{
        if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey)return;
        const bar=this.selectionBar,buttons=Array.from(bar.querySelectorAll('button')),current=buttons.indexOf(bar.doc.activeElement as HTMLButtonElement);
        if(current<0)return;
        const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
        if(!step&&e.key!=='Home'&&e.key!=='End')return;
        const next=step?(current+step+buttons.length)%buttons.length:e.key==='Home'?0:buttons.length-1;
        e.preventDefault();e.stopPropagation();buttons.forEach((button,i)=>button.tabIndex=i===next?0:-1);buttons[next].focus();
      });
      this.selectionBar.addEventListener('focusin',()=>{
        const bar=this.selectionBar,which=bar.doc.activeElement;
        for(const button of Array.from(bar.querySelectorAll('button')))button.tabIndex=button===which?0:-1;
      });
    }
    this.layoutContextToolbar();this.drawSelectionActions();this.queueSelectionTools();
    this.contentEl.win.requestAnimationFrame(()=>{if(!this.contextEl.isConnected)return;this.contextEl.scrollLeft=scroll;this.updateToolbarEdges();});
  }
  private get editingFavorite(){return this.tool==='pen'&&this.activePenFavorite?.draft.pen===this.pen;}
  private get currentNib(){
    return this.tool==='pen'?normalizedNib(this.pen,this.editingFavorite?this.activePenFavorite?.draft.ink.nib:this.penNib):undefined;
  }
  private get solidNib(){return this.currentNib==='flat'||this.currentNib==='gel';}
  private get ink():InkProfile{
    if(this.editingFavorite&&this.activePenFavorite)return this.activePenFavorite.draft.ink;
    const nib=this.currentNib;
    if(nib==='flat'||nib==='gel'){
      const profiles=this.plugin.settings.inkNibProfiles;
      return profiles[nib]??(profiles[nib]={...DEFAULT_INK,nib});
    }
    return this.plugin.settings.inkProfiles[this.pen]??(this.plugin.settings.inkProfiles[this.pen]={...DEFAULT_INK});
  }
  private snapshotTip(ink:InkProfile){
    const copied=clone(ink),nib=this.currentNib;
    delete copied.nib;
    if(nib)copied.nib=nib;
    if(this.solidNib)copied.style='solid';
    return copied;
  }
  private saveInkDefaults(){if(!this.editingFavorite)void this.run(()=>this.plugin.saveSettings());}
  private restoreOrdinaryPen(){
    const previous=this.activePenFavorite?.ordinary;if(!previous)return;
    this.activePenFavorite=undefined;
    this.pen=previous.pen;this.width=previous.width;this.penNib=previous.nib;
  }
  private async choosePenNib(pen:Pen,nib?:Nib){
    const book=this.book;await this.finishGesture(true);
    if(!this.valid||this.closed||this.book!==book)return false;
    this.restoreOrdinaryPen();
    this.pen=pen;this.penNib=normalizedNib(pen,nib??(pen==='highlighter'?'flat':undefined));
    this.syncBallpointIcon();
    return true;
  }
  private captureInkDraft():InkDraft{
    const nib=this.currentNib;
    const profile=this.activePenFavorite?.draft.ink??(nib==='flat'||nib==='gel'?this.plugin.settings.inkNibProfiles[nib]:this.plugin.settings.inkProfiles[this.pen])??DEFAULT_INK;
    return {pen:this.pen,width:this.width,color:this.color,ink:this.snapshotTip(profile)};
  }
  private ownsInkFavoriteActions(book:Notebook){
    return this.valid&&!this.closed&&this.book===book&&this.root.isConnected&&
      this.app.workspace.getActiveViewOfType(PenbookView)===this;
  }
  private async applyInkFavorite(id:string){
    const book=this.book;if(!this.ownsInkFavoriteActions(book))return;
    await this.finishGesture(true);
    if(!this.ownsInkFavoriteActions(book))return;
    const preset=this.plugin.settings.penFavorites.find(p=>p.id===id);if(!preset)return;
    const ordinary=this.activePenFavorite?.ordinary??{pen:this.pen,width:this.width,nib:this.penNib};
    const draft=draftFromInkPreset(preset);
    this.activePenFavorite={id,draft,ordinary};this.pen=draft.pen;this.width=draft.width;
    this.setTool('pen');
  }
  private penLabel(pen:Pen,nib?:unknown){
    const selected=normalizedNib(pen,nib);
    if(selected==='gel')return t("啫喱笔");
    if(selected==='flat')return t("平头荧光笔");
    if(selected==='round')return t("圆头荧光笔");
    return {ballpoint:t("圆珠笔"),fountain:t("钢笔"),brush:t("画笔"),pencil:t("铅笔"),highlighter:t("荧光笔")}[pen];}
  private drawQuickInkFavorites(parent:HTMLElement){
    const {visible,more}=quickInkPresets(this.plugin.settings.penFavorites);
    if(!visible.length&&!this.activePenFavorite)return; // first save lives in the pen panel
    const group=parent.createDiv({cls:'pb-ink-favorites-strip',attr:{role:'group','aria-label':t("快捷笔收藏")}});
    for(const preset of visible){
      const b=this.button(group,'',t("使用收藏：{0}，{1}，笔宽 {2}",preset.name,this.penLabel(preset.pen,preset.ink.nib),widthInMm(preset.width)),async()=>{
        await this.applyInkFavorite(preset.id);
        Array.from(this.contextEl.querySelectorAll<HTMLButtonElement>('button[data-pb-favorite-id]')).find(el=>el.dataset.pbFavoriteId===preset.id)?.focus({preventScroll:true});
      },this.activePenFavorite?.id===preset.id);
      b.dataset.pbFavoriteId=preset.id;
      const swatch=b.createSpan({cls:'pb-ink-favorite-swatch',attr:{'aria-hidden':'true'}});
      swatch.setCssProps({'--pb-favorite-color':preset.color});
      pathIcon(b,PEN_ICONS[preset.pen],19);
    }
    const menu=this.button(group,'','管理笔收藏',()=>this.inkFavoritesPanel(menu));
    pathIcon(menu,TOOLBAR_ICONS.favorites,22);
    if(more)menu.title=t('{0}（{1}）',t("管理笔收藏"),t("收藏 +{0}",more));
    menu.removeAttribute('aria-pressed');menu.setAttribute('aria-haspopup','dialog');
  }
  private inkFavoritesPanel(anchor:HTMLElement){
    const book=this.book;if(!this.ownsInkFavoriteActions(book))return;
    popover(anchor,(panel,close)=>{
      panel.addClass('pb-ink-favorites-panel');panel.setAttribute('aria-label',t("笔收藏"));
      const message:Record<Extract<InkPresetEdit,{ok:false}>['error'],string>={
        'invalid-name':t("请输入 1–40 个字的收藏名称。"),'duplicate-name':t("已有同名收藏，请换个名称。"),'invalid-ink':t("当前颜色或笔宽不受支持。"),'invalid-id':t("这个收藏标识不可用。"),'missing-id':t("这个收藏已被移除。"),limit:t("最多保存 {0} 个笔收藏。",INK_PRESET_LIMIT),
      };
      const action=(parent:HTMLElement,text:string,run:()=>void|Promise<void>,cls?:string)=>{
        const b=parent.createEl('button',{text,cls,attr:{type:'button'}});
        b.onclick=()=>void this.run(run);
        return b;
      };
      const layout=(title:string,back=false)=>{
        panel.empty();panelHeader(panel,title,close,back?draw:undefined);
        const body=panel.createDiv('pb-ink-favorites-body');
        const status=body.createEl('p',{cls:'pb-ink-favorite-status',attr:{role:'status','aria-live':'polite'}});
        return {body,status};
      };
      const focused=()=>panel.querySelector<HTMLElement>('input, .pb-ink-favorites-body button')?.focus({preventScroll:true});
      const persist=async(result:InkPresetEdit,status:HTMLElement)=>{
        if(!this.ownsInkFavoriteActions(book)){close();return false;}
        if(!result.ok){status.setText(message[result.error]);return false;}
        const previous=this.plugin.settings.penFavorites;
        this.plugin.settings.penFavorites=result.presets;
        try{await this.plugin.saveSettings();}
        catch{if(this.plugin.settings.penFavorites===result.presets)this.plugin.settings.penFavorites=previous;status.setText(t("保存失败，请重试。"));return false;}
        if(this.activePenFavorite&&!result.presets.some(p=>p.id===this.activePenFavorite?.id)){
          // Keep this tab's current edited brush usable, but remove its saved identity.
          this.activePenFavorite.id='';
        }
        return true;
      };
      const nameEditor=(preset?:InkPreset)=>{
        const {body,status}=layout(preset?t("重命名笔收藏"):t("保存当前画笔"),true);
        const label=body.createEl('label',{cls:'pb-ink-favorite-name',text:t("收藏名称")});
        const input=label.createEl('input',{attr:{type:'text',value:preset?.name??'',autocomplete:'off'}});
        let composing=false,busy=false;
        input.addEventListener('compositionstart',()=>{composing=true;});
        input.addEventListener('compositionend',()=>{composing=false;});
        const save=async()=>{
          if(composing||busy)return;
          busy=true;
          try{
            const live=preset&&this.plugin.settings.penFavorites.find(p=>p.id===preset.id);
            if(preset&&!live){status.setText(message['missing-id']);return;}
            const result=editInkPresets(this.plugin.settings.penFavorites,{
              type:live?'replace':'create',id:live?.id??uid(),name:input.value,
              draft:live?draftFromInkPreset(live):this.captureInkDraft(),
            });
            if(!await persist(result,status))return;
            this.drawContext();draw(t("已保存笔收藏。"));
          }finally{busy=false;}
        };
        const saveButton=action(body,t("保存"),save,'mod-cta');saveButton.setAttribute('aria-label',t("保存笔收藏"));
        input.addEventListener('keydown',e=>{
          if(e.key!=='Enter'||e.isComposing||composing)return;
          e.preventDefault();e.stopPropagation();void this.run(save);
        });
        input.focus({preventScroll:true});
      };
      const confirmation=(kind:'overwrite'|'delete'|'reset',preset?:InkPreset)=>{
        const text=kind==='reset'?t("清空所有笔收藏？"):kind==='delete'?t("删除「{0}」？",preset?.name):t("用当前画笔覆盖「{0}」的设置？",preset?.name);
        const {body,status}=layout(t("确认笔收藏操作"),true);
        body.createEl('p',{text:text+t(" 已写入笔记的笔迹不会改变。")});
        action(body,t("取消"),()=>draw());
        let busy=false;
        action(body,kind==='overwrite'?t("覆盖"):kind==='delete'?t("删除"):t("清空"),async()=>{
          if(busy)return;busy=true;
          try{
            const live=preset&&this.plugin.settings.penFavorites.find(p=>p.id===preset.id);
            if(kind!=='reset'&&!live){status.setText(message['missing-id']);return;}
            const result=kind==='reset'?editInkPresets(this.plugin.settings.penFavorites,{type:'reset'}):
              kind==='delete'?editInkPresets(this.plugin.settings.penFavorites,{type:'delete',id:live!.id}):
              editInkPresets(this.plugin.settings.penFavorites,{type:'replace',id:live!.id,name:live!.name,draft:this.captureInkDraft()});
            if(!await persist(result,status))return;
            this.drawContext();draw(kind==='overwrite'?t("已覆盖笔收藏。"):kind==='delete'?t("已删除笔收藏。"):t("已清空笔收藏。"));
          }finally{busy=false;}
        },'mod-warning');focused();
      };
      const draw=(notice='')=>{
        const {body,status}=layout(t("笔收藏"));status.setText(notice);
        const presets=this.plugin.settings.penFavorites;
        if(presets.length<INK_PRESET_LIMIT)action(body,t("保存当前画笔"),()=>nameEditor(),'mod-cta');
        else body.createEl('p',{text:t("已保存 {0} 个；删除一个后才可另存。",INK_PRESET_LIMIT)});
        if(this.activePenFavorite)action(body,t("返回普通画笔"),async()=>{
          await this.finishGesture(true);if(!this.ownsInkFavoriteActions(book)){close();return;}this.restoreOrdinaryPen();close();this.drawContext();
        });
        if(!presets.length)body.createEl('p',{text:t("还没有笔收藏。保存后可一键切换颜色、笔型与笔宽。")});
        for(const preset of presets){
          const item=body.createDiv({cls:'pb-ink-favorite-entry',attr:{role:'group','aria-label':preset.name}});
          const label=action(item,`${preset.name} · ${this.penLabel(preset.pen,preset.ink.nib)} · ${widthInMm(preset.width)}`,async()=>{
            close();await this.applyInkFavorite(preset.id);
          },'pb-ink-favorite-title');
          label.dataset.pbFavoriteUse=preset.id;
          label.setAttribute('aria-label',t("应用收藏：{0}，{1}，笔宽 {2}",preset.name,this.penLabel(preset.pen,preset.ink.nib),widthInMm(preset.width)));
          const ops=item.createDiv({cls:'pb-ink-favorite-actions'});
          for(const [name,handle] of [[t("重命名"),()=>nameEditor(preset)],[t("用当前画笔覆盖"),()=>confirmation('overwrite',preset)],[t("删除"),()=>confirmation('delete',preset)]] as const){
            action(ops,name,handle).setAttribute('aria-label',`${name}：${preset.name}`);
          }
        }
        if(presets.length)action(body,t("清空所有收藏"),()=>confirmation('reset'));
        if(notice)focused();
      };
      draw();
    });
  }
  private chooseColor(color:string,record=true){
    if(this.tool==='tape')this.tapeColor=color;else this.color=color;
    const settings=this.plugin.settings,history=this.usingHighlighterPalette?settings.highlighterPalette.history:settings.colorHistory;
    if(record){history.splice(0,history.length,...[color,...history.filter(c=>c!==color)].slice(0,24));void this.plugin.saveSettings();}
    if(this.tool==='text')this.applyTextStyle();
  }
  private colorPanel(anchor:HTMLElement){
    const settings=this.plugin.settings,marker=this.usingHighlighterPalette?settings.highlighterPalette:undefined;
    const tool=this.tool,book=this.book;
    const samePalette=()=>this.tool===tool&&this.book===book&&this.usingHighlighterPalette===!!marker;
    inkPalette(anchor,{title:marker?t("荧光笔颜色"):undefined,value:this.tool==='tape'?this.tapeColor:this.color,
      presets:marker?.presets??settings.presetColors,history:marker?.history??settings.colorHistory,
      choose:c=>{if(samePalette()){this.chooseColor(c,false);this.drawContext();}},
      presetsChanged:marker?()=>{if(samePalette())this.drawContext();}:undefined,
      save:()=>void this.plugin.saveSettings(),cancelEyedropper:()=>this.stopEyedropper?.(),
      eyedropper:(panel,button,choose)=>{if(!samePalette())return;this.stopEyedropper?.();this.clearInkHover();this.sampleColor=true;
        this.stopEyedropper=pageEyedropper({root:this.root,panel,button,surfaces:()=>this.surfaces,
          raster:(s,signal)=>this.pdfs.canvas(s.page,book,this.renderer,1,'all',signal),
          choose:c=>{if(samePalette())choose(c);},ended:()=>{this.sampleColor=false;this.stopEyedropper=undefined;},
          failed:err=>new Notice(errorText(err))});
      }});
  }
  private inkStroke(points:Point[],ruler?:RulerLatch){
    const pinned=ruler?.pencil,ink=pinned?{...pinned.ink}:this.snapshotTip(this.ink);
    // A ruler-guided stroke uses the selected width, not the hardware pressure curve.
    if(ruler)ink.sensitivity=0;
    if(ruler&&(pinned||this.pen==='pencil')){
      const width=pinned?.width??this.width,origin=points[0],margin=ruledGraphiteClearance(width,true);
      // A constant support distance pins every old grain relative to the guide.
      const [dx,dy]=rulerEdgeOffset(ruler,origin[0],origin[1],[[0,0]],margin);
      const samples=points.map(([x,y]):Point=>[x+dx,y+dy,.5]);
      return {...stroke(samples,pinned?.color??this.color,width,'pencil',true),pencilTexture:'grain' as const,ink,strokeStyle:ink.style};
    }
    const samples=ruler?points.map(([x,y]):Point=>[x,y,.5]):points;
    const graphite=this.pen==='pencil';
    return this.snapToRulerEdge({...stroke(samples,this.color,this.width,this.pen,graphite),...(graphite?{pencilTexture:'grain' as const}:{}),ink,strokeStyle:ink.style,...(this.pen==='highlighter'&&ink.nib==='flat'?{rectHighlighter:true as const}:{})},ruler);
  }
  private penSamples(g:Gesture):Point[]{
    if(g.inkContact?.stationary)return [g.points[0]];
    if(!this.ink.straight||g.ruler)return g.points;
    const first=g.points[0],last=g.points.at(-1)!;
    return [first,[last[0],this.pen==='highlighter'?first[1]:last[1],last[2]]];
  }
  private drawPendingPen(g:Gesture){
    g.penPreview=g.snapped??this.inkStroke(this.penSamples(g),g.ruler);
    this.paintUI(g.surface,g.penPreview);
  }
  private snapToRulerEdge(mark:Item,ruler?:RulerLatch){
    if(!ruler)return mark;
    const fill=mark.kind==='stroke'&&(mark.strokeStyle??mark.ink?.style??'solid')==='solid';
    const actual=fill?(usesRectHighlighter(mark)?rectangularHighlighterRings(mark).flat():this.renderer.strokeOutline(mark)):mark.points??[];
    const [x,y]=rulerEdgeOffset(ruler,mark.x,mark.y,actual,fill?0:(mark.width??2)/2);
    mark.x+=x;mark.y+=y;return mark;
  }
  private ruledShape(g:Gesture){
    return this.snapToRulerEdge(this.makeShape(g.start,g.last,g.lastMoved,!g.ruler),g.ruler);
  }
  private penWidthSample(panel:HTMLElement){
    const canvas=panel.createEl('canvas',{cls:'pb-pen-preview',attr:{'aria-label':t("当前笔尖预览")}});
    const sample=()=>{
      const bounds=canvas.getBoundingClientRect(),w=bounds.width||280,h=bounds.height||70;
      const dpr=panel.win.devicePixelRatio||1;
      canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));
      const ctx=canvas.getContext('2d');if(!ctx)return;
      ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
      // Use document widths directly, rather than magnifying a thin stroke.
      const margin=Math.min(w/4,Math.max(14,this.width)),points:Point[]=Array.from({length:80},(_,i)=>
        [margin+(w-2*margin)*i/79,h*(.5+.2*Math.sin(i/13)),.18+.75*Math.sin(i/79*Math.PI)]);
      const mark=this.inkStroke(points);mark.color=getComputedStyle(panel).getPropertyValue('--text-normal').trim();
      this.renderer.draw(ctx,mark);
    };sample();return sample;
  }
  private penPanel(anchor:HTMLElement){popover(anchor,(panel,close)=>{panel.addClass('pb-tool-panel');const draw=()=>{
    panel.empty();panelHeader(panel,this.penLabel(this.pen,this.currentNib),()=>{close();this.drawContext();});
    const sample=this.penWidthSample(panel);
    const tip=async(pen:Pen,nib?:Nib)=>{
      if(await this.choosePenNib(pen,nib)){draw();panel.querySelector<HTMLButtonElement>('.pb-choice-cards button[aria-pressed=true]')?.focus({preventScroll:true});}
    };
    if(this.pen==='highlighter'){
      const group=panel.createDiv({attr:{role:'group','aria-label':t("荧光笔笔尖")}});
      cards(group,[{value:'round' as const,label:t("圆头"),preview:el=>el.createDiv('pb-tip-preview pb-tip-round')},{value:'flat' as const,label:t("平头"),preview:el=>el.createDiv('pb-tip-preview pb-tip-flat')}],this.currentNib==='flat'?'flat':'round',nib=>void this.run(()=>tip('highlighter',nib))).addClass('pb-nib-cards');
    }else if(this.pen!=='pencil'){
      const group=panel.createDiv({attr:{role:'group','aria-label':t("书写笔类型")}});
      cards(group,[{value:'fountain',label:t("钢笔"),path:PEN_ICONS.fountain},{value:'ballpoint',label:t("圆珠笔"),path:PEN_ICONS.ballpoint},
        {value:'brush',label:t("画笔"),path:PEN_ICONS.brush},{value:'gel',label:t("啫喱笔"),path:PEN_ICONS.ballpoint}],
        this.currentNib==='gel'?'gel':this.pen,
        p=>void this.run(()=>p==='gel'?tip('ballpoint','gel'):tip(p)));
    }
    if(this.currentNib==='gel')panel.createEl('p',{cls:'pb-panel-note',text:t("此笔尖只用实线；圆头荧光笔和普通画笔的虚线、点线设置保留。")});
    submenuRow(section(panel),t("笔收藏"),()=>this.inkFavoritesPanel(anchor),'','bookmark');
    const group=section(panel);const update=(key:keyof InkProfile,n:number)=>{Object.assign(this.ink,{[key]:n});this.saveInkDefaults();sample();};
    if(!['pencil','highlighter'].includes(this.pen)){slider(group,t("压力灵敏度"),this.ink.sensitivity,0,100,1,n=>update('sensitivity',n));slider(group,t("笔尖扁平度"),this.ink.flatness,0,100,1,n=>update('flatness',n),n=>n===0?t("圆头"):`${Math.round(n)}%`);}
    if(this.pen!=='pencil')slider(group,t("画笔稳定性"),this.ink.stability,0,100,1,n=>update('stability',n));
    const settings=section(panel,t("设置"));
    const flow=(g:HTMLElement)=>{
      toggle(g,t("减少滞后"),this.ink.reduceLatency,v=>{this.ink.reduceLatency=v;this.saveInkDefaults();});
      toggle(g,t("直线绘制"),this.ink.straight,v=>{this.ink.straight=v;this.saveInkDefaults();});
    };
    const alignment=(g:HTMLElement)=>{
      toggle(g,t("Auto Shape（停笔识别）"),this.ink.autoShape!==false,v=>{this.ink.autoShape=v;this.saveInkDefaults();});
      toggle(g,t("启用 S Pen"),this.plugin.settings.penEnabled,v=>{this.plugin.settings.penEnabled=v;void this.plugin.saveSettings();});
    };
    const options=()=>{panel.empty();panelHeader(panel,t("笔设置"),close,draw);const g=section(panel);flow(g);alignment(g);};
    if(['pencil','highlighter'].includes(this.pen)){
      flow(settings);
      const entry=submenuRow(settings,t("绘制并对齐"),()=>{
        panel.empty();
        const header=panelHeader(panel,t("绘制并对齐"),close,()=>{
          draw();panel.querySelector<HTMLButtonElement>('[data-pb-align-entry]')?.focus({preventScroll:true});
        });
        alignment(section(panel));
        header.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
      });
      entry.dataset.pbAlignEntry='';
    }
    else{submenuRow(settings,t("笔设置"),options,'','settings');submenuRow(settings,t("手写辅助"),()=>{panel.empty();panelHeader(panel,t("手写辅助"),close,draw);const g=section(panel);toggle(g,t("Auto Shape（停笔识别）"),this.ink.autoShape!==false,v=>{this.ink.autoShape=v;this.saveInkDefaults();});toggle(g,t("与其他形状对齐"),this.ink.alignShapes,v=>{this.ink.alignShapes=v;this.saveInkDefaults();});},'','handwriting');submenuRow(settings,t("数学助手"),()=>{panel.empty();panelHeader(panel,t("数学助手"),close,draw);panel.createEl('p',{text:t("本地四则运算。输入表达式即可计算，手写识别暂未加入。")});const input=panel.createEl('input',{attr:{placeholder:t("例如 (12 + 8) / 4"),'aria-label':t("数学表达式")}}),output=panel.createEl('output');input.oninput=()=>{try{output.setText(String(calculate(input.value)));}catch{output.setText('');}};},'','math');}
  };draw();});}
  private widthPanel(anchor:HTMLElement){
    popover(anchor,(panel,close)=>{
      const draw=()=>{
        panel.empty();panelHeader(panel,t("笔宽"),()=>{close();this.drawContext();});
        const sample=this.penWidthSample(panel);
        widthSlider(section(panel),t("笔宽"),this.width,.5,30,.1,n=>{this.width=n;sample();});
        if(this.solidNib){
          panel.createEl('p',{cls:'pb-panel-note',text:t("平头荧光笔与啫喱笔只用实线。切回圆头或普通画笔可继续使用之前的虚线、点线。")});
          return;
        }
        submenuRow(section(panel),t("笔画类型"),()=>{
          panel.empty();panelHeader(panel,t("笔画类型"),close,draw);
          const group=section(panel);
          for(const [value,label] of [['solid',t("纯色")],['dashed',t("虚线")],['dotted',t("点线")]] as const){
            const button=row(group,label,()=>{this.ink.style=value;this.saveInkDefaults();draw();},this.ink.style===value?'✓':'');
            button.createDiv('pb-stroke-style').dataset.style=value;
          }
        },this.ink.style==='solid'?t("纯色"):this.ink.style==='dashed'?t("虚线"):t("点线"));
      };
      draw();
    });
  }
  private eraserTypes(anchor:HTMLElement){popover(anchor,(panel,close)=>{const draw=()=>{panel.empty();panelHeader(panel,t("橡皮擦类型"),close);const current=this.plugin.settings.eraser==='stroke'?'stroke':this.plugin.settings.eraserPrecision==='fine'?'fine':'standard';cards(panel,[{value:'fine',label:t("精细橡皮擦"),path:ERASER_ICONS.pixel},{value:'standard',label:t("标准橡皮擦"),path:ERASER_ICONS.pixel},{value:'stroke',label:t("笔画橡皮擦"),path:ERASER_ICONS.stroke}],current,value=>{this.plugin.settings.eraser=value==='stroke'?'stroke':'pixel';this.plugin.settings.eraserPrecision=value==='fine'?'fine':'standard';void this.plugin.saveSettings();this.drawContext();draw();});panel.createEl('p',{cls:'pb-panel-note',text:current==='fine'?t("精细橡皮擦：保持当前尺寸，精确擦除接触区域。"):current==='standard'?t("标准橡皮擦：按 3 像素短段擦除笔迹。"):t("笔画橡皮擦：触碰后移除整条笔迹。")});};draw();});}
  private eraserPanel(anchor:HTMLElement){popover(anchor,(panel,close)=>{const draw=()=>{panel.empty();panelHeader(panel,t("橡皮擦设置"),close);const g=section(panel);toggle(g,t("仅擦除荧光笔痕迹"),this.plugin.settings.eraserOnly==='highlighter',v=>{this.plugin.settings.eraserOnly=v?'highlighter':'all';void this.plugin.saveSettings();draw();});toggle(g,t("只擦除胶带"),this.plugin.settings.eraserOnly==='tape',v=>{this.plugin.settings.eraserOnly=v?'tape':'all';void this.plugin.saveSettings();draw();});row(g,t("清除页面"),()=>{close();void this.clearPage();},'',undefined,true);const settings=section(panel,t("设置"));toggle(settings,t("自动取消选择"),this.plugin.settings.eraserAutoPrevious,v=>{this.plugin.settings.eraserAutoPrevious=v;void this.plugin.saveSettings();});toggle(settings,t("启用 S Pen"),this.plugin.settings.penEnabled,v=>{this.plugin.settings.penEnabled=v;void this.plugin.saveSettings();});};draw();});}
  private tapePanel(anchor:HTMLElement){popover(anchor,(panel,close)=>{panelHeader(panel,t("胶带"),close);const preview=panel.createDiv('pb-tape-preview');preview.createSpan({text:t('隐藏内容')});const sample=preview.createDiv();sample.style.background=this.tapeColor;const g=section(panel,t("设置"));toggle(g,t("直条胶布"),this.tapeStraight,v=>this.tapeStraight=v);row(g,t("移除所有胶带"),()=>void this.run(async()=>{close();if(!await confirmAction(this.app,t("移除所有胶带"),t("移除此页的所有未锁定胶带？可通过撤销恢复。"),t("移除")))return;const before=this.snapshot();this.page.items=this.page.items.filter(o=>o.kind!=='tape'||o.locked);this.changed(before);this.repaint();}),'',undefined,true);});}
  private shapePanel(anchor:HTMLElement){popover(anchor,(panel,close)=>{
    panel.setAttribute('aria-label',t("图形设置"));panelHeader(panel,t('自动识别图形'),close);
    const g=section(panel,t("设置"));toggle(g,t("书写时停笔识别图形"),this.ink.autoShape!==false,v=>{this.ink.autoShape=v;void this.plugin.saveSettings();});
    panel.createEl('p',{cls:'pb-panel-note',text:t("图形工具：画完松开立即识别。笔工具：画完按住约半秒识别；吸附后绕图形中心调整尺寸，松手确定，Esc 取消。无法确定的笔迹保持原样，转换后可撤销。")});
    const advanced=section(panel,t("高级选项"));toggle(advanced,t("与其他形状对齐"),this.ink.alignShapes,v=>{this.ink.alignShapes=v;void this.plugin.saveSettings();});
    if(this.tool==='shape')this.shapeFillControls(advanced,t("新图形填充"),this.shapeDraftFill(),this.color,style=>{
      if(!panel.isConnected||this.tool!=='shape')return;
      close();
      if(sameShapeFill(this.shapeDraftFill(),style))return;
      const previous=this.plugin.settings.shapeFill;
      this.plugin.settings.shapeFill=style;
      void this.run(async()=>{try{await this.plugin.saveSettings();}catch(error){
        if(this.plugin.settings.shapeFill===style){if(previous)this.plugin.settings.shapeFill=previous;else delete this.plugin.settings.shapeFill;}
        throw error;
      }});
    });
  });}
  private shapeDraftFill():ShapeFillStyle{return this.plugin.settings.shapeFill??{mode:this.ink.fill?'inherit':'none'};}
  private shapeFillControls(parent:HTMLElement,title:string,initial:ShapeFillStyle|undefined,fallback:string,apply:(style:ShapeFillStyle)=>void){
    const fields=parent.createDiv('pb-shape-fill');
    const label=fields.createEl('label',{text:title}),select=label.createEl('select',{attr:{'aria-label':title}});
    if(!initial)select.createEl('option',{text:t("多种填充"),attr:{value:'',disabled:'disabled'}});
    for(const [value,text] of [['none',t("无填充")],['inherit',t("跟随描边颜色")],['custom',t("自定义颜色")]])select.createEl('option',{text,attr:{value}});
    select.value=initial?.mode??'';
    const colorLabel=fields.createEl('label',{text:t("填充色")}),color=colorLabel.createEl('input',{attr:{type:'color','aria-label':t("填充色")}});
    color.value=initial?.mode==='custom'?initial.color:normalizedFillColor(fallback)??'#000000';
    const button=fields.createEl('button',{text:t("应用填充"),cls:'mod-cta',attr:{type:'button'}});
    const update=()=>{colorLabel.hidden=select.value!=='custom';button.disabled=!select.value;};select.onchange=update;update();
    button.onclick=()=>{
      const mode=select.value;
      if(mode==='none'||mode==='inherit'){apply({mode});return;}
      const value=normalizedFillColor(color.value);if(mode==='custom'&&value)apply({mode,color:value});
    };
  }
  private laserPanel(anchor:HTMLElement){popover(anchor,(panel,close)=>{const draw=()=>{panel.empty();panelHeader(panel,t("激光笔"),close);cards(panel,[{value:'dot',label:t("点"),path:UI_ICONS.dot},{value:'line',label:t("线"),path:SHAPE_ICONS.line}],this.laserMode,value=>{this.laserMode=value;draw();});};draw();});}
  private applyTextStyle(){if(this.inlineEditor){this.inlineEditor.refresh();return;}const selected=this.page.items.filter(o=>this.selection.has(o.id)&&['text','sticky','link'].includes(o.kind)&&!o.locked);if(!selected.length||this.page.locked)return;const before=this.snapshot(),{pinned,...style}=this.textStyle;selected.forEach(o=>Object.assign(o,style,{color:this.color}));this.changed(before);this.repaint();}
  private textContext(control:(title:string,path:string,active:boolean,fn:(b:HTMLButtonElement)=>void)=>HTMLButtonElement,separator:()=>void){
    const ink=this.button(this.contextEl,'','Penbook 随手写',()=>this.scribbleSettings(ink),Boolean(this.scribbleProvider));pathIcon(ink,TOOLBAR_ICONS.scribble,22);
    const size=this.button(this.contextEl,'',t("字号 {0}",this.textStyle.fontSize),()=>popover(size,(panel,close)=>{panelHeader(panel,t("字号"),close);slider(panel,t("字号"),this.textStyle.fontSize,8,120,1,n=>{this.textStyle.fontSize=n;this.applyTextStyle();size.setText(String(n));},n=>String(n));}));size.setText(String(this.textStyle.fontSize));
    fontSelect(this.contextEl,this.textStyle.font,font=>{this.textStyle.font=font;this.applyTextStyle();});
    control(t("粗体"),UI_ICONS.bold,this.textStyle.bold,()=>{this.textStyle.bold=!this.textStyle.bold;this.applyTextStyle();this.drawContext();});control(t("斜体"),UI_ICONS.italic,this.textStyle.italic,()=>{this.textStyle.italic=!this.textStyle.italic;this.applyTextStyle();this.drawContext();});
    control(t("文字对齐"),this.textStyle.align==='center'?UI_ICONS.alignCenter:this.textStyle.align==='right'?UI_ICONS.alignRight:UI_ICONS.alignLeft,false,b=>popover(b,(panel,close)=>{panelHeader(panel,t("对齐"),close);cards(panel,[{value:'left',label:t("左对齐"),path:UI_ICONS.alignLeft},{value:'center',label:t("居中"),path:UI_ICONS.alignCenter},{value:'right',label:t("右对齐"),path:UI_ICONS.alignRight}],this.textStyle.align,align=>{this.textStyle.align=align;this.applyTextStyle();this.drawContext();});}));
    control(t("行距"),UI_ICONS.lineHeight,false,b=>popover(b,(panel,close)=>{panelHeader(panel,t("行距"),close);slider(panel,t("行距"),this.textStyle.lineHeight,1,3,.1,n=>{this.textStyle.lineHeight=n;this.applyTextStyle();},n=>n.toFixed(1));}));control(t("固定文本工具"),UI_ICONS.pin,this.textStyle.pinned,()=>{this.textStyle.pinned=!this.textStyle.pinned;this.drawContext();});separator();
  }
  private contrast(hex:string){const n=parseInt(hex.replace('#',''),16);return(((n>>16)&255)*.299+((n>>8)&255)*.587+(n&255)*.114)>150?'#000000':'#ffffff';}
  private setTool(tool:Tool){this.stopEyedropper?.();if(this.handTape)this.handTape.cancelled=true;const refresh=this.tool!==tool&&normalizeToolbar(this.plugin.settings.writingToolbar).hidden.some(t=>t===this.tool||t===tool);if(tool!==this.tool){this.cancelTableDraft();this.connectorStart=undefined;if(tool!=='shape'){this.connectorMode=false;this.leaveQuickDiagram();}this.cancelScribble();this.externalScratch?.cancel();this.inlineEditor?.finish(true,true);}if(tool!=='lasso'){this.bendEdit=undefined;this.contourEdit=undefined;this.cancelPolygon();}void this.run(()=>this.finishGesture(true));if(tool==='eraser'&&this.tool!=='eraser')this.previousTool=this.tool;if(tool!=='lasso'&&tool!=='text')this.selection.clear();this.tool=tool;this.reading=false;this.syncRuler();for(const[t,b]of this.penButtons){b.toggleClass('is-active',t===tool);b.setAttribute('aria-pressed',String(t===tool));}for(const s of this.surfaces)s.sheet.toggleClass('is-reading',tool==='hand');if(refresh)this.drawToolbar();else this.drawContext();this.drawFooter();this.updateSelectionBar();this.repaint();}
  private syncSidebarActive(){
    const id=this.page.id;
    if(id===this.sidebarActiveId)return;
    this.pageCards.get(this.sidebarActiveId??'')?.removeClass('is-active');this.pageCards.get(id)?.addClass('is-active');this.sidebarActiveId=id;
  }
  private finishInitialAndroidPage(surface:Surface){
    const sidebar=this.initialAndroidSidebar;
    if(!sidebar||surface.page!==this.page||surface.epoch!==this.renderEpoch)return;
    const win=this.contentEl.win;
    // Present the page before synchronously constructing thumbnails/observers.
    win.requestAnimationFrame(()=>win.requestAnimationFrame(()=>{
      if(this.initialAndroidSidebar!==sidebar||this.sidebar!==sidebar||!sidebar.isConnected||!this.valid||this.closed)return;
      if(surface.epoch!==this.renderEpoch||surface.page!==this.page)return;
      if(this.root.hasClass('pb-sidebar-hidden')||this.root.hasClass('pb-immersive'))this.initialAndroidSidebar=undefined;
      else this.drawSidebar();
    }));
  }
  // Old PDF imports stored the file name and source page as a synthetic title.
  // Hide only that exact legacy value; do not rename users' saved pages.
  private sidebarPageTitle(p:Page){
    const bg=p.background,res=bg&&this.book.resources[bg.resource];
    if(res?.type==='pdf'&&bg&&p.title===res.name.replace(/\.pdf$/i,'')+' · '+((bg.page??0)+1))return '';
    return p.title.trim();
  }
  private sidebarOverview=false;
  private sidebarFilter:'all'|'bookmarks'|'outline'='all';
  private sidebarSearchOpen=false;
  private sidebarTab:'pages'|'outline'|'files'='pages';
  private drawSidebar(){
    this.initialAndroidSidebar=undefined;
    const structure=JSON.stringify([this.sidebarOverview,this.sidebarFilter,this.sidebarSearchOpen,this.sidebarTab,this.sidebarTab==='files'?Object.entries(this.book.resources).map(([k,r])=>[k,r.name]):null,this.sidebarQuery,this.book.pages.map(p=>[p.id,p.title,p.outline,p.locked,p.bookmark,p.width,p.height,p.tags,p.paper,p.color,p.spacing,p.background,p.backgroundRotation])]);
    if(!this.sidebarQuery&&this.sidebar===this.sidebarElement&&structure===this.sidebarStructure){this.syncSidebarActive();this.pendingThumbs.add(this.page.id);for(const p of this.book.pages){if(this.store||unloaded(p))continue;const old=this.sidebarItems.get(p.id);if(!old||old.items!==p.items||old.length!==p.items.length){this.pendingThumbs.add(p.id);this.sidebarItems.set(p.id,{items:p.items,length:p.items.length});}}if(this.thumbFrame===undefined)this.thumbFrame=this.contentEl.win.requestAnimationFrame(()=>{this.thumbFrame=undefined;for(const id of this.pendingThumbs)this.thumbPainters.get(id)?.();this.pendingThumbs.clear();});return;}
    this.sidebarStructure=structure;this.sidebarElement=this.sidebar;this.thumbPainters.clear();this.pageCards.clear();this.sidebarPixels.clear();this.sidebarActiveId=this.page.id;this.sidebarItems.clear();this.pendingThumbs.clear();if(this.thumbFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.thumbFrame);this.thumbFrame=undefined;
    this.thumbsController?.abort();this.thumbsController=new AbortController();const signal=this.thumbsController.signal;
    this.thumbObservers.forEach(o=>o.disconnect());this.thumbObservers=[];
    const wasVisible=!!this.sidebar.querySelector('search:not([hidden]):not([inert])');
    const hideSearch=!this.sidebarSearchOpen&&wasVisible&&this.sidebarTab==='pages'&&this.contentEl.win.matchMedia('(prefers-reduced-motion:no-preference)').matches;
    const revealSearch=this.sidebarSearchOpen&&this.sidebarTab==='pages'&&!wasVisible;
    this.thumbEpoch++;const epoch=this.thumbEpoch;this.sidebar.empty();
    this.sidebar.toggleClass('pb-overview',this.sidebarOverview);
    this.sidebar.onkeydown=e=>{if(e.key==='Escape'&&this.sidebarOverview){e.preventDefault();e.stopPropagation();this.sidebarOverview=false;this.drawSidebar();this.sidebar.querySelector<HTMLButtonElement>('.pb-side-head button')?.focus();}};
    const top=this.sidebar.createDiv('pb-side-top'),head=top.createDiv('pb-side-head');
    const mini=(el:HTMLElement,label:string,path:string,fn:()=>void)=>{
      const b=el.createEl('button',{cls:'clickable-icon pb-side-action',attr:{type:'button','aria-label':label,title:label}});pathIcon(b,path,18);b.onclick=fn;return b;
    };
    mini(head,t("页面概览"),this.sidebarOverview?ICONS.fit:ICONS.fullscreen,()=>{this.sidebarOverview=!this.sidebarOverview;this.drawSidebar();}).setAttribute('aria-expanded',String(this.sidebarOverview));
    const names={pages:t("页面"),outline:t("目录"),files:t("附件")};
    head.createEl('strong',{text:names[this.sidebarTab]});
    mini(head,t("关闭"),UI_ICONS.close,()=>{this.sidebarOverview=false;this.root.addClass('pb-sidebar-hidden');this.drawToolbar();this.drawSidebar();this.toolbarLeft.querySelector<HTMLButtonElement>('button')?.focus();});
    const nav=top.createDiv({cls:'pb-side-tabs',attr:{role:'group','aria-label':t("笔记本导航")}});
    const tabs=['pages','outline','files'] as const;
    for(const tab of tabs){
      const label=names[tab],b=nav.createEl('button',{attr:{type:'button','aria-label':label,title:label,'aria-pressed':String(this.sidebarTab===tab)}});
      icon(b,tab==='pages'?'sidebar':tab==='outline'?'file':'image',19);
    }
    slidingSegments(this.sidebar,nav,tabs.indexOf(this.sidebarTab),i=>{this.sidebarTab=tabs[i];this.drawSidebar();});
    const body=this.sidebar.createDiv('pb-side-body');
    if(this.sidebarTab==='outline'){
      let hits=0;
      this.book.pages.forEach((p,i)=>{const title=p.outline||this.sidebarPageTitle(p);if(!title)return;hits++;
        const b=body.createEl('button',{cls:'pb-side-entry',attr:{type:'button'}});icon(b,p.bookmark?'bookmark':'file',16);
        b.createSpan({text:title});b.createEl('small',{text:String(i+1)});b.onclick=()=>this.goTo(i);});
      if(!hits)body.createEl('p',{cls:'pb-side-empty',text:t("为页面添加大纲标题后，会显示在这里。")});return;
    }
    if(this.sidebarTab==='files'){
      const files=Object.entries(this.book.resources);
      for(const [key,r] of files){
        const row=body.createDiv('pb-side-entry');icon(row,r.type==='pdf'?'pdf':'image',16);row.createSpan({text:r.name});
        const index=this.book.pages.findIndex(p=>p.background?.resource===key||!unloaded(p)&&p.items.some(o=>o.resource===key));
        if(index>=0){const go=row.createEl('button',{text:String(index+1),attr:{type:'button','aria-label':t("第 {0} 页",index+1)}});go.onclick=()=>this.goTo(index);}
      }
      if(!files.length)body.createEl('p',{cls:'pb-side-empty',text:t("这本笔记还没有图片或 PDF 附件。")});return;
    }
    const actions=body.createDiv('pb-side-filters'),filterWrap=actions.createSpan({cls:'pb-side-filter-wrap'}),pick=filterWrap.createEl('select',{cls:'pb-side-filter',attr:{'aria-label':t("筛选页面")}});
    for(const [value,label] of [['all',t("全部页面")],['bookmarks',t("已加书签")],['outline',t("已加入目录")]])pick.createEl('option',{value,text:label});
    dropdownIcon(filterWrap);
    pick.value=this.sidebarFilter;pick.onchange=()=>{this.sidebarFilter=pick.value as typeof this.sidebarFilter;this.drawSidebar();};
    const searchToggle=mini(actions,t("搜索页面与内容"),ICONS.search,()=>{
      this.sidebarSearchOpen=!this.sidebarSearchOpen;
      if(!this.sidebarSearchOpen)this.sidebarQuery='';
      this.drawSidebar();
      this.sidebar.querySelector<HTMLElement>(this.sidebarSearchOpen?'input[type=search]':'[data-pb-search-toggle]')?.focus({preventScroll:true});
    });
    searchToggle.dataset.pbSearchToggle='';searchToggle.setAttribute('aria-expanded',String(this.sidebarSearchOpen));
    const searchWrap=body.createEl('search',{cls:'pb-page-search'});searchWrap.hidden=!this.sidebarSearchOpen&&!hideSearch;
    if(hideSearch){searchWrap.inert=true;searchWrap.addClass('pb-search-closing');const finish=()=>{searchWrap.hidden=true;};searchWrap.addEventListener('animationend',finish,{once:true});this.contentEl.win.setTimeout(finish,220);}
    if(revealSearch)searchWrap.addClass('pb-search-revealing');
    const search=searchWrap.createDiv('pb-search-clip').createDiv('pb-search-inset').createEl('input',{attr:{type:'search',placeholder:t("搜索页面与内容"),'aria-label':t("搜索页面与内容"),value:this.sidebarQuery}});
    const filter=()=>{
      this.sidebarQuery=search.value;
      const start=search.selectionStart,end=search.selectionEnd;
      this.drawSidebar();
      const next=this.sidebar.querySelector('input');
      next?.focus({preventScroll:true});
      if(start!==null&&end!==null)next?.setSelectionRange(start,end);
    };
    search.addEventListener('input',e=>{if(!('isComposing' in e&&e.isComposing))filter();});
    search.addEventListener('compositionend',()=>{if(search.isConnected)filter();});
    const query=normalizeQuery(this.sidebarQuery),cards=body.createDiv(query?'pb-side-search-results':'pb-side-grid');
    if(query){
      if(!this.sidebarPageIndex||this.sidebarIndexedBook!==this.book){
        this.sidebarIndexedBook=this.book;
        this.sidebarPageIndex=this.book.pages.map(indexPage);
      }
      const hits=this.sidebarPageIndex.flatMap(p=>{const hit=matchPage(p,query);return hit?[hit]:[];});
      body.createEl('p',{cls:'pb-search-status',text:hits.length?t("{0} 页匹配",hits.length):t("没有匹配的页面。"),attr:{role:'status'}});
      let limit=40;
      const show=()=>{
        cards.empty();
        for(const hit of hits.slice(0,limit)){
          const p=this.book.pages[hit.index],caption=hit.kind==='item'?t("文字对象"):hit.kind==='pdf'?t("PDF 文字"):hit.kind==='ocr'?t("识别文字"):t("页面");
          const button=cards.createEl('button',{cls:'pb-page-card pb-search-result',text:`${hit.index+1}. ${p.title||t("未命名页面")} · ${caption}`,attr:{type:'button'}});
          button.toggleClass('is-active',hit.index===this.index);
          button.onclick=()=>void this.run(()=>this.goToSearchHit(hit,query));
        }
        if(hits.length>limit)cards.createEl('button',{text:t("显示更多结果"),attr:{type:'button'}}).onclick=()=>{
          limit+=40;show();
          cards.querySelectorAll<HTMLButtonElement>('.pb-search-result')[limit-40]?.focus();
        };
      };
      show();
      return;
    }
    const thumbnails=new Map<Element,()=>void>(),thumbnailObserver=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){thumbnailObserver.unobserve(entry.target);thumbnails.get(entry.target)?.();thumbnails.delete(entry.target);}},{root:this.sidebar});this.thumbObservers.push(thumbnailObserver);
    const mobileV2=Platform.isMobileApp&&!!this.store,large=mobileV2||this.book.pages.length>256;
    this.book.pages.forEach((p,i)=>{
      if(this.sidebarFilter==='bookmarks'&&!p.bookmark||this.sidebarFilter==='outline'&&!p.outline&&!this.sidebarPageTitle(p))return;
      const card=cards.createDiv('pb-page-card');card.toggleClass('is-active',i===this.index);card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label',p.title||t("第 {0} 页",i+1));
      this.pageCards.set(p.id,card);
      if(!this.store&&!unloaded(p))this.sidebarItems.set(p.id,{items:p.items,length:p.items.length});
      const thumbScale=Math.min(160/p.width,512/p.height),thumb=card.createEl('canvas'),thumbWidth=Math.max(1,Math.round(p.width*thumbScale)),thumbHeight=Math.max(1,Math.round(p.height*thumbScale));
      if(large){thumb.width=thumb.height=1;thumb.addClass('pb-thumb-lazy');thumb.setCssProps({'--pb-thumb-ratio':thumbWidth+'/'+thumbHeight});}
      else{thumb.width=thumbWidth;thumb.height=thumbHeight;const ctx=thumb.getContext('2d');if(ctx){ctx.save();ctx.scale(thumbScale,thumbScale);this.renderer.paper(ctx,p);ctx.restore();}}
      const caption=card.createDiv('pb-thumb-caption');caption.createSpan({text:String(i+1),cls:'pb-folio'});
      const title=this.sidebarPageTitle(p);if(title)caption.createSpan({text:title,cls:'pb-thumb-title',attr:{title}});
      const more=mini(caption,t("更多页面操作"),ICONS.more,()=>{});more.onclick=e=>{e.stopPropagation();this.pageMenu(e,p);};more.onkeydown=e=>e.stopPropagation();if(p.bookmark)icon(card.createSpan({cls:'pb-page-star'}),'bookmark',18);if(p.locked){card.setAttribute('aria-label',t("{0} · 已锁定",p.title||t("第 {0} 页",i+1)));const badge=card.createSpan({cls:'pb-page-lock',attr:{title:t("页面已锁定"),'aria-label':t("页面已锁定")}});icon(badge,'lock',16);}
      const visit=()=>{if(this.sidebarOverview){this.sidebarOverview=false;this.drawSidebar();}this.goTo(i);};card.onclick=visit;card.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.pageMenu(e,p);};card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();visit();}};
      card.draggable=true;card.ondragstart=e=>e.dataTransfer?.setData('application/penbook-page',p.id);card.ondragover=e=>{if(e.dataTransfer?.types.includes('application/penbook-page'))e.preventDefault();};card.ondrop=e=>{e.preventDefault();const id=e.dataTransfer?.getData('application/penbook-page'),from=this.book.pages.findIndex(p=>p.id===id);if(from>=0&&from!==i){const before=this.snapshot();const [moved]=this.book.pages.splice(from,1);this.book.pages.splice(i,0,moved);this.index=i;this.changed(before);this.render();}};
      const cardPageId=p.id;
      const paint=()=>void this.run(async()=>{
        if(signal.aborted||this.root.hasClass('pb-sidebar-hidden')||this.root.hasClass('pb-immersive'))return;
        const p=this.book.pages[i];if(p?.id!==cardPageId)return;
        const surface=this.surfaces.find(s=>s.page===p&&s.bg.width>1&&s.visible&&s.backgroundReady);
        // Let the main view paint its PDF first. The active thumbnail can then
        // reuse that raster instead of taking its own turn in the PDF queue.
        if(mobileV2&&p===this.page&&!surface&&this.surfaces.some(s=>s.page===p&&!s.backgroundReady))return;
        const canvas=createEl('canvas');canvas.width=thumbWidth;canvas.height=thumbHeight;
        try{
          const ctx=canvas.getContext('2d');if(!ctx)return;
          if(surface)ctx.drawImage(surface.bg,0,0,canvas.width,canvas.height);
          else try{await this.pdfs.background(canvas,p,this.book,this.renderer,thumbScale,signal);}
          catch(error){if(!Platform.isAndroidApp||!exceedsPdfBudget(error))throw error;ctx.save();ctx.scale(thumbScale,thumbScale);this.renderer.paper(ctx,p);ctx.restore();}
          if(signal.aborted||epoch!==this.thumbEpoch||!card.isConnected)return;
          ctx.save();ctx.scale(thumbScale,thumbScale);await this.renderer.objects(ctx,p,this.book,Platform.isAndroidApp);ctx.restore();
          if(this.book.pages[i]!==p||signal.aborted||epoch!==this.thumbEpoch||!card.isConnected)return;
          if(large){
            thumb.width=thumbWidth;thumb.height=thumbHeight;this.sidebarPixels.delete(p.id);this.sidebarPixels.set(p.id,thumb);
            if(this.sidebarPixels.size>64){
              const old=this.sidebarPixels.keys().next().value,image=old?this.sidebarPixels.get(old):undefined;
              if(old&&image){this.sidebarPixels.delete(old);image.width=image.height=1;
                const parent=image.parentElement,painter=this.thumbPainters.get(old);
                if(parent&&painter){thumbnails.set(parent,painter);thumbnailObserver.observe(parent);}
              }
            }
          }
          const c=thumb.getContext('2d');if(!c)return;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,thumb.width,thumb.height);c.drawImage(canvas,0,0,thumb.width,thumb.height);
        }finally{canvas.width=canvas.height=1;}
      });
      this.thumbPainters.set(p.id,paint);if(i===this.index)paint();else{thumbnails.set(card,paint);thumbnailObserver.observe(card);}
    });
    const add=cards.createEl('button',{cls:'pb-sidebar-add',attr:{type:'button','aria-label':t("添加页面")}});icon(add,'plus',22);add.createSpan({text:t("添加页面")});add.onclick=()=>void this.run(()=>this.addPage());
  }
  private layoutFooter(){
    const footer=this.footer;if(!footer?.isConnected)return;
    const box=footer.getBoundingClientRect(),status=this.statusBar?.getBoundingClientRect();
    let right=0,below=0;
    if(status&&status.width&&status.height&&status.left<box.right&&status.right>box.left&&status.top<box.bottom&&status.bottom>box.top){
      // Normal desktop: share the bottom edge with Obsidian without moving its status bar.
      // A narrow split or a long native status bar needs a second row, not covered buttons.
      if(status.left-box.left>=480)right=Math.ceil(box.right-status.left)+6;
      else below=Math.ceil(Math.min(status.height,box.bottom-status.top));
    }
    footer.style.setProperty('--pb-host-status-right',right+'px');footer.style.setProperty('--pb-host-status-below',below+'px');
  }
  private drawFooter(){
    this.syncPageAudio();
    if(!this.footer)return;this.footer.empty();this.button(this.footer,'‹','上一页',()=>this.navigate(-1));
    const page=this.footer.createEl('input',{attr:{type:'number',min:'1',max:String(this.book.pages.length),value:String(this.index+1),title:t("跳转到页码")}});page.onchange=()=>this.goTo(Math.max(0,Math.min(this.book.pages.length-1,Number(page.value)-1||0)));
    this.footer.createSpan({text:`/ ${this.book.pages.length}`});this.button(this.footer,'›','下一页',()=>this.navigate(1));
    this.select(this.footer,{single:t("单页"),continuous:t("连续滚动"),spread:t("双页")},this.layout,v=>{this.readingInput();this.explicitReadingLayout=true;this.layout=v;this.drawPages();this.queueReadingSave();});
    const lock=this.pageZoomLocked;
    this.button(this.footer,'−','缩小',()=>this.setZoom(this.zoom/1.2)).disabled=lock;
    this.footer.createSpan({text:`${Math.round(this.zoom*100)}%`});
    this.button(this.footer,'＋','放大',()=>this.setZoom(this.zoom*1.2)).disabled=lock;
    const fit=this.button(this.footer,'','适合宽度',()=>this.fit());icon(fit,'fit');fit.disabled=lock;
    const lockButton=this.button(this.footer,'',lock?'解锁页面缩放':'锁定页面缩放',()=>{this.setPageZoomLocked(!lock);this.footer.querySelector<HTMLElement>('[data-pb-zoom-lock]')?.focus({preventScroll:true});},lock);
    lockButton.dataset.pbZoomLock='';icon(lockButton,lock?'lock':'unlock');
    this.metricsEl=this.inkMetrics?this.footer.createSpan({text:this.inkMetrics.summary(),attr:{title:t("最近 120 个预览帧；提交并非屏幕实际发光时间。关闭后丢弃本次统计。")}}):undefined;
  }
  private fit(){if(!this.stage)return;this.setZoom(Math.max(.1,(this.stage.clientWidth-48)/(this.layout==='spread'?this.page.width*2+24:this.page.width)));}
  private setPageZoomLocked(locked:boolean){this.finishViewportZoom();this.pageZoomLocked=locked;this.pinch=undefined;this.drawFooter();}
  private anchorAt(point?:ClientPoint){
    const bounds=this.stage.getBoundingClientRect(),p=point??{x:bounds.left+this.stage.clientWidth/2,y:bounds.top+this.stage.clientHeight/2};
    const horizontal=this.layout==='spread'||this.layout==='continuous'&&this.plugin.settings.scrollDirection==='horizontal';
    const i=pageAtOffset(this.pageShells.length,horizontal?p.x:p.y,n=>{const r=this.pageShells[n].sheet.getBoundingClientRect();return horizontal?r.right:r.bottom;});
    const shell=this.pageShells[i]??this.shellMap.get(this.page);
    if(shell)return zoomAnchor(shell.sheet,this.pagesEl,p);
  }
  private setZoom(value:number){
    if(this.pageZoomLocked||!Number.isFinite(value)||!this.stage)return;
    this.readingInput();this.finishViewportZoom();void this.run(()=>this.finishGesture(true));
    const anchor=this.anchorAt();if(anchor)this.commitViewportZoom(limitZoom(value),anchor);
  }
  private viewportWheel(e:WheelEvent){
    if(!e.ctrlKey&&!e.metaKey)return;
    e.preventDefault();
    if(!e.cancelable&&!this.zoomDrag||this.pageZoomLocked||this.gesture||this.touches.size||!Number.isFinite(e.deltaY)||e.deltaY===0)return;
    const point={x:e.clientX,y:e.clientY},anchor=this.zoomDrag?.anchor??this.anchorAt(point);
    if(!anchor)return;
    const current=this.zoomDrag?.zoom??this.zoom;
    const precise=Platform.isMacOS&&e.ctrlKey&&!e.metaKey&&e.deltaMode===0;
    const hostFactor=precise?(this.zoomDrag?.hostFactor??desktopPageZoom(this.contentEl.win)):undefined;
    this.previewViewportZoom(hostFactor===undefined?wheelZoom(current,e.deltaY,e.deltaMode,this.stage.clientHeight):
      touchpadZoom(current,e.deltaY,hostFactor),anchor,'wheel',hostFactor);
  }
  private previewViewportZoom(zoom:number,anchor:ZoomAnchor,source:'wheel'|'pinch',hostFactor?:number){
    const win=this.contentEl.win;
    if(!this.zoomDrag){
      this.inlineEditor?.finish(true,true);
      const horizontal=this.layout==='spread'||this.layout==='continuous'&&this.plugin.settings.scrollDirection==='horizontal';
      const style=win.getComputedStyle(this.pagesEl),gap=parseFloat(horizontal?style.columnGap:style.rowGap)||0;
      const base=this.pageShells.findIndex(shell=>shell.sheet===anchor.sheet);
      const nearby=base<0?[]:this.pageShells.slice(Math.max(0,base-6),base+7);
      const candidates=new Set(nearby);
      for(const surface of this.surfaces){const shell=this.shellMap.get(surface.page);if(surface.visible&&shell)candidates.add(shell);}
      const gapSheets=base<0||!gap?[]:[...candidates].filter(shell=>shell.index!==base).map(shell=>({sheet:shell.sheet,offset:shell.index-base}));
      for(const item of gapSheets)item.sheet.addClass('pb-zoom-gap-corrected');
      this.zoomDrag={zoom,anchor,source,hostFactor,gap,gapAxis:horizontal?'x':'y',gapSheets,origin:previewOffset(anchor,this.pagesEl.getBoundingClientRect()),start:{...anchor.target}};
    }
    this.zoomDrag.zoom=zoom;
    if(this.zoomFrame===undefined)this.zoomFrame=win.requestAnimationFrame(()=>{
      this.zoomFrame=undefined;const drag=this.zoomDrag;
      if(!drag||!this.pagesEl.isConnected)return;
      const {anchor,origin,start}=drag,ratio=drag.zoom/this.zoom;
      this.pagesEl.addClass('pb-zoom-preview');
      // Keep the fixed inter-page gap identical in preview and layout. Only
      // nearby sheets and already mounted surfaces change; no frame-time layout reads.
      for(const item of drag.gapSheets)item.sheet.setCssProps({['--pb-preview-gap-'+drag.gapAxis]:pageGapCompensation(item.offset,drag.gap,ratio)+'px'});
      // Cached origin geometry; no synchronous layout reads in pointer-move frames.
      this.pagesEl.setCssProps({'--pb-preview-x':(origin.x+anchor.target.x-start.x)+'px',
        '--pb-preview-y':(origin.y+anchor.target.y-start.y)+'px',
        '--pb-preview-origin-x':anchor.origin.x+'px','--pb-preview-origin-y':anchor.origin.y+'px','--pb-preview-zoom':String(ratio)});
      this.queueInkHover();
    });
    if(this.zoomSettle!==undefined)win.clearTimeout(this.zoomSettle);
    if(source==='wheel')this.zoomSettle=win.setTimeout(()=>this.finishViewportZoom(),140);
  }
  private finishViewportZoom(commit=true){
    const win=this.contentEl.win,drag=this.zoomDrag;
    if(this.zoomFrame!==undefined)win.cancelAnimationFrame(this.zoomFrame);
    if(this.zoomSettle!==undefined)win.clearTimeout(this.zoomSettle);
    this.zoomDrag=undefined;this.zoomFrame=undefined;this.zoomSettle=undefined;
    this.pagesEl?.removeClass('pb-zoom-preview');
    if(drag)for(const item of drag.gapSheets){item.sheet.removeClass('pb-zoom-gap-corrected');item.sheet.style.removeProperty('--pb-preview-gap-'+drag.gapAxis);}
    if(commit&&drag&&this.pagesEl?.isConnected)this.commitViewportZoom(drag.zoom,drag.anchor);
  }
  private commitViewportZoom(value:number,anchor:ZoomAnchor){
    if(value===this.zoom&&!this.pinch)return;
    this.inlineEditor?.finish(true,true);
    this.zoom=value;this.pagesEl.setCssProps({'--pb-page-zoom':String(value)});
    const now=paperPoint(anchor);
    this.stage.scrollLeft+=now.x-anchor.target.x;this.stage.scrollTop+=now.y-anchor.target.y;
    for(const s of this.surfaces)if(s.visible)s.refresh?.();
    this.drawFooter();this.queueReadingSave();this.queuePageTracking();this.queueSelectionTools();this.queueInkHover();
  }
  private syncPageShellHighlight(){
    const active=this.shellMap.get(this.page);
    if(active===this.activeShell)return;
    this.activeShell?.sheet.removeClass('is-active');active?.sheet.addClass('is-active');this.activeShell=active;
  }
  private drawPages(){
    this.inlineEditor?.finish(true,true);this.releaseSurfaces();
    this.pageObservers.forEach(o=>o.disconnect());this.pageObservers=[];
    for(const s of this.surfaces)if(s.ui.parentElement===this.stage)s.ui.remove();
    this.renderEpoch++;const epoch=this.renderEpoch;this.pagesEl.empty();this.pagesEl.toggleClass('pb-spread',this.layout==='spread');this.pagesEl.toggleClass('pb-horizontal',this.layout==='continuous'&&this.plugin.settings.scrollDirection==='horizontal');this.surfaces=[];this.pageShells=[];this.shellMap.clear();this.activeShell=undefined;
    this.pagesEl.setCssProps({'--pb-page-zoom':String(this.zoom)});
    const pages=this.layout==='continuous'?this.book.pages:this.layout==='spread'?this.book.pages.slice(Math.floor(this.index/2)*2,Math.floor(this.index/2)*2+2):[this.page];
    const lazy=this.usesLazyPageShells(pages.length),shells=new Map<Element,PageShell>(),observer=this.layout==='continuous'&&!lazy?new IntersectionObserver(entries=>{
      if(epoch!==this.renderEpoch||!this.valid||this.closed)return;
      for(const entry of entries){
        const shell=shells.get(entry.target);if(!shell)continue;
        if(entry.isIntersecting){if(!this.zoomDrag)shell.attach();continue;}
        if(shell.surface&&!this.zoomDrag)this.cullPageShell(shell,lazy);
      }
    },{root:this.stage,rootMargin:'400px'}):undefined;if(observer)this.pageObservers.push(observer);
    const activePage=this.page;
    for(const p of pages){
      const sheet=this.pagesEl.createDiv('pb-sheet');sheet.toggleClass('is-active',p===activePage);
      sheet.setCssProps({'--pb-page-width':p.width+'px','--pb-page-height':p.height+'px'});
      const shell:PageShell={page:p,sheet,index:this.pageShells.length,attach:()=>{
        if(shell.surface){shell.surface.refresh?.();return shell.surface;}
        const p=shell.page;
        sheet.toggleClass('is-reading',this.reading||this.tool==='hand');
      const bg=sheet.createEl('canvas',{cls:'pb-bg'}),pdfSvg=pageSvg(p.width,p.height,'pb-vector-bg');
      pdfSvg.classList.add('pb-vector-hidden');sheet.appendChild(pdfSvg);
      const ink=sheet.createEl('canvas',{cls:'pb-ink'}),inkSvg=pageSvg(p.width,p.height,'pb-vector-ink');
      sheet.appendChild(inkSvg);
      const text=sheet.createDiv('pb-text-layer'),ui=sheet.createEl('canvas',{cls:'pb-interaction'});
      for(const c of[bg,ink,ui]){c.width=1;c.height=1;}
      const backgroundResource=p.background&&this.book.resources[p.background.resource];
      const s:Surface={page:p,backgroundResource,backgroundData:Object.getOwnPropertyDescriptor(backgroundResource??{},'data')?.value,sheet,bg,pdfSvg,ink,vectorInk:new VectorInk(inkSvg),ui,text,epoch,w:1,h:1};
      shell.surface=s;this.surfaces.push(s);
      let requestedZoom:number|undefined;
      const renderPage=async()=>{
        const p=s.page;
        if(epoch!==this.renderEpoch||!sheet.isConnected||s.visible&&this.zoom===requestedZoom)return;
        const z=this.zoom,maxPixels=Platform.isAndroidApp?androidPdfMemory.rasterPixels:4_000_000,scale=Math.min(2,Math.max(.25,this.contentEl.win.devicePixelRatio*z),Math.sqrt(maxPixels/(p.width*p.height)));
        const w=Math.max(1,Math.round(p.width*scale)),h=Math.max(1,Math.round(p.height*scale));
        requestedZoom=z;s.controller?.abort();s.visible=true;
        const controller=new AbortController();s.controller=controller;
        const live=()=>epoch===this.renderEpoch&&!controller.signal.aborted&&sheet.isConnected;
        const resized=w!==s.w||h!==s.h;
        if(resized){s.w=w;s.h=h;ui.width=w;ui.height=h;this.releaseBlendBackdrop(s);s.paintVersion=(s.paintVersion??0)+1;this.paintUI(s);}
        if(s.textZoom!==undefined&&s.textZoom!==z){
          const ratio=z/s.textZoom;text.setCssProps({'--pb-text-zoom':String(ratio),'--pb-text-size':100/ratio+'%'});text.addClass('pb-text-zoom-stale');
        }
        const mount=(result:NonNullable<ReturnType<PDFs['cachedVectorBackground']>>)=>{
          try{
            const vector=parseVectorMarkup(pdfVectorMarkup(result.scene,'p'+uid(),result.viewport,result.crop,p.width,p.height));
            if(!vector)return false;
            pdfSvg.replaceChildren(...Array.from(vector.children,c=>pdfSvg.ownerDocument.importNode(c,true)));pdfSvg.classList.remove('pb-vector-hidden');bg.width=bg.height=1;
            return true;
          }catch{return false;}
        };
        const visibleVector=pdfSvg.hasChildNodes()&&!pdfSvg.classList.contains('pb-vector-hidden');
        const cached=this.pdfs.cachedVectorBackground(p);
        if(!visibleVector&&(!cached||!mount(cached))&&(resized||!s.backgroundReady)){
          const next=ownerElement(sheet.doc,'canvas');next.width=w;next.height=h;
          try{
            await this.pdfs.background(next,p,this.book,this.renderer,scale,controller.signal);
            if(!live())return;
            bg.width=w;bg.height=h;const ctx=bg.getContext('2d');if(!ctx)throw Error(t('无法创建页面画布，请关闭不需要的笔记本后重试。'));ctx.drawImage(next,0,0);
            s.memoryNotice?.remove();s.memoryNotice=undefined;
          }catch(error){
            if(!Platform.isAndroidApp||!exceedsPdfBudget(error))throw error;
            if(!live())return;
            bg.width=bg.height=1;
            s.memoryNotice??=sheet.createDiv({cls:'pb-pdf-memory-notice',text:t('该页 PDF 超出手机预览的内存预算。仍可编辑笔迹，原 PDF 未修改。')});
          }finally{next.width=next.height=1;}
        }
        if(!live())return;
        const firstBackground=!s.backgroundReady;
        s.backgroundReady=true;
        await this.paint(s);
        if(!live())return;
        this.finishInitialAndroidPage(s);
        if(firstBackground&&Platform.isMobileApp&&this.store&&p===this.page)this.contentEl.win.requestAnimationFrame(()=>{
          if(live())this.thumbPainters.get(p.id)?.();
        });
        if(this.reading&&p.background&&!s.memoryNotice&&this.book.resources[p.background.resource]?.type==='pdf')await this.pdfTextLayer(s,z,controller.signal);
        if(!live())return;
        if(!p.background){mountDatedPlannerLinks(text,p,z,target=>{if(this.book.pages.some(page=>page.id===target)){this.activate(s);void this.run(()=>{this.goToId(target);});}});s.textZoom=z;text.removeClass('pb-text-zoom-stale');}
        if(visibleVector||cached!==undefined||s.memoryNotice)return;
        const result=await this.pdfs.vectorBackground(p,this.book,controller.signal);
        if(result&&live()){mount(result);if(this.writingZoom?.pageId===p.id)this.writingZoom.requestRefresh();}
      };
      const paint=()=>void this.run(async()=>{
        try{await renderPage();}catch(error){this.finishInitialAndroidPage(s);throw error;}
      });
      s.refresh=paint;
      ui.addEventListener('pointerdown',e=>this.pointerDown(e,s));ui.addEventListener('pointermove',e=>this.pointerMove(e,s));ui.addEventListener('pointerup',e=>void this.run(()=>{this.pointerUp(e);}));ui.addEventListener('pointercancel',e=>this.pointerCancel(e));ui.addEventListener('pointerleave',()=>{if(!this.gesture){this.hover=undefined;this.paintUI(s);}});ui.addEventListener('lostpointercapture',e=>{if(this.handTape?.pointer===e.pointerId)this.handTape=undefined;if(this.touches.has(e.pointerId))this.pointerCancel(e);else if(this.gesture?.pointer===e.pointerId&&!this.gesture.ending)void this.run(()=>this.finishGesture(false));});
      ui.addEventListener('contextmenu',e=>{e.preventDefault();if(this.scribbleProvider&&this.tool==='text'&&('pointerType'in e&&e.pointerType==='pen'||!!this.scribblePanel&&e.button===0))return;this.pageMenu(e);});ui.addEventListener('dblclick',e=>{if(this.reading||this.inlineEditor||performance.now()-this.inlineClosedByPointer<550||!['lasso','text','sticky'].includes(this.tool))return;const pt=this.point(e,s),o=[...s.page.items].reverse().find(o=>contains(o,pt[0],pt[1]));if(o)void this.run(()=>this.editItem(o,pt));});
      let press:{x:number;y:number;tape:boolean}|undefined;
      ui.addEventListener('pointerdown',e=>{if(e.isPrimary)press={x:e.clientX,y:e.clientY,tape:this.handTape?.pointer===e.pointerId&&this.handTape.surface===s};});
      ui.addEventListener('click',e=>{if(this.inlineEditor){e.stopPropagation();return;}if(press&&!press.tape&&(this.reading||this.tool==='hand')&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<6){const point=this.point(e,s),link=s.page.pdfLinks?.find(l=>point[0]>=l.x&&point[0]<=l.x+l.w&&point[1]>=l.y&&point[1]<=l.y+l.h);if(link)void this.run(()=>link.page?Promise.resolve(this.goToId(link.page)):this.openLink(link.url??''));}});
      text.addEventListener('pointerdown',()=>this.activate(s));
      if(lazy||!observer||s.page===this.page)paint();return s;
      }};
      this.pageShells.push(shell);this.shellMap.set(p,shell);
      if(p===activePage)this.activeShell=shell;
      if(!lazy||p===activePage)shell.attach();
      if(observer){shells.set(sheet,shell);observer.observe(sheet);}
    }
    const source=this.surfaces.find(s=>s.page.id===this.writingZoom?.pageId);
    if(source)this.writingZoom?.attach(source);
    this.syncRuler();
    this.queuePageTracking();this.queueSelectionTools();
  }
  private cullPageShell(shell:PageShell,detach:boolean){
    const s=shell.surface;if(!s||s.page===this.page||this.gesture?.surface===s||this.gesture?.pageDrag?.peers.includes(s)||
      this.writingZoom?.pageId===s.page.id||this.inlineEditingId&&this.inlineEditor||this.touches.size)return;
    if(s.visible)this.releaseSurface(s);
    if(detach){shell.surface=undefined;const at=this.surfaces.indexOf(s);if(at>=0)this.surfaces.splice(at,1);s.sheet.empty();}
  }
  private usesLazyPageShells(count:number){return this.layout==='continuous'&&(count>256||Platform.isAndroidApp&&!!this.store);}
  private updateNearbyShells(){
    if(this.zoomDrag||!this.usesLazyPageShells(this.pageShells.length))return;
    const r=this.stage.getBoundingClientRect(),horizontal=this.plugin.settings.scrollDirection==='horizontal';
    const low=(horizontal?r.left:r.top)-400,high=(horizontal?r.right:r.bottom)+400;
    const bound=(i:number)=>{const v=this.pageShells[i].sheet.getBoundingClientRect();return horizontal?v.right:v.bottom;};
    const nearby=new Set<PageShell>();
    for(let i=pageAtOffset(this.pageShells.length,low,bound);i>=0&&i<this.pageShells.length;i++){
      const shell=this.pageShells[i],v=shell.sheet.getBoundingClientRect();
      if((horizontal?v.left:v.top)>high)break;
      nearby.add(shell);
    }
    if(Platform.isAndroidApp&&nearby.size>3){
      const here=this.shellMap.get(this.page),at=here?.index??0;
      const candidates=[...nearby].sort((a,b)=>Math.abs(a.index-at)-Math.abs(b.index-at));
      nearby.clear();if(here)nearby.add(here);for(const candidate of candidates){if(nearby.size===3)break;nearby.add(candidate);}
    }
    // Drop the previous rasters before allocating new ones during fast scroll.
    for(const current of [...this.surfaces]){const shell=this.shellMap.get(current.page);if(shell&&!nearby.has(shell))this.cullPageShell(shell,true);}
    for(const shell of nearby)shell.attach();
  }
  private explicitReadingLayout=false;
  private readingViewport(){
    if(!this.stage?.isConnected||!this.stage.clientWidth||!this.stage.clientHeight)return;
    const bounds=this.stage.getBoundingClientRect(),left=bounds.left+this.stage.clientLeft;
    const edge=bounds.top+this.stage.clientTop,bottom=edge+this.stage.clientHeight;
    const top=this.contextRow?.parentElement===this.stage?Math.max(edge,Math.min(bottom,this.contextRow.getBoundingClientRect().bottom)):edge;
    return {left,top,right:left+this.stage.clientWidth,bottom,width:this.stage.clientWidth,height:bottom-top};
  }
  private prepareReadingRestore(){
    if(!this.readingNew||!this.file)return;
    this.readingNew=false;
    if(this.didOpenReadingNotebook){
      this.layout='continuous';this.zoom=.8;this.tool='pen';this.pen='fountain';this.penNib=undefined;this.reading=false;
      this.width=this.plugin.settings.penWidth;this.color=this.plugin.settings.penColor;
    }
    this.didOpenReadingNotebook=true;this.explicitReadingLayout=false;
    const previous=readingPosition(this.app,this.file.path);
    if(!previous||!this.book.pages.length)return;
    if(previous.layout!==undefined){this.layout=previous.layout;this.explicitReadingLayout=true;}
    if(previous.zoom!==undefined)this.zoom=previous.zoom;
    if(previous.pen){
      const draft=clone(previous.pen),id=draft.presetId;
      const ordinary={pen:this.pen,width:this.width,nib:this.penNib};
      this.activePenFavorite={ordinary,draft,id:id&&this.plugin.settings.penFavorites.some(p=>p.id===id)?id:''};
      this.pen=draft.pen;this.width=draft.width;this.penNib=draft.ink.nib;
    }
    if(isExplicitReadingOpen(this.leaf,this.file.path))return;
    const {anchor,index}=resolveReadingPage(this.book.pages,previous);
    this.index=index;this.readingResume={book:this.book,file:this.file,epoch:readingEpoch(this.app),mark:anchor};
  }
  private queueReadingRestore(){
    if(this.readingRestoreFrame!==undefined||!this.readingResume)return;
    const pending=this.readingResume;
    let attempt=0;
    const run=()=>{
      this.readingRestoreFrame=undefined;
      if(this.readingResume!==pending)return;
      if(this.closed||!this.valid||!readingPositionsEnabled(this.app)||readingEpoch(this.app)!==pending.epoch||
        this.file!==pending.file||this.book!==pending.book||isExplicitReadingOpen(this.leaf,pending.file.path)){
        this.readingResume=undefined;return;
      }
      const viewport=this.readingViewport(),sheet=(this.layout==='continuous'?this.pageShells[this.index]:this.surfaces.find(s=>s.page===this.page))?.sheet;
      if(viewport&&viewport.height>0&&sheet?.isConnected){
        const bounds=sheet.getBoundingClientRect();
        if(bounds.width>0&&bounds.height>0){
          this.readingScrollQuiet=true;
          this.stage.scrollTo({...scrollOffset(pending.mark,bounds,viewport,{left:this.stage.scrollLeft,top:this.stage.scrollTop}),behavior:'instant'});
          this.readingResume=undefined;return;
        }
      }
      // A split panel can be created before it has a measurable width. Retry
      // only briefly, then let actual activation retry instead of polling.
      if(++attempt<5)this.readingRestoreFrame=this.contentEl.win.requestAnimationFrame(run);
    };
    this.readingRestoreFrame=this.contentEl.win.requestAnimationFrame(run);
  }
  private readingInput(){
    this.readingNew=false;this.readingResume=undefined;this.readingScrollQuiet=false;
    if(readingPositionsEnabled(this.app))this.readingInteractionEpoch=readingEpoch(this.app);
  }
  private isReadingActive(){
    return this.app.workspace.getActiveViewOfType(PenbookView)===this;
  }
  private sampleReadingPosition(){
    const epoch=readingEpoch(this.app);
    if(!this.valid||this.closed||!readingPositionsEnabled(this.app)||this.readingInteractionEpoch!==epoch||
      !this.file||this.readingResume||this.zoomDrag||!this.stage?.isConnected)return;
    const viewport=this.readingViewport();if(!viewport||viewport.height<1)return;
    let surface:Pick<Surface,'page'|'sheet'>|undefined,index=this.index;
    if(this.layout==='continuous'){
      const horizontal=this.plugin.settings.scrollDirection==='horizontal';
      index=pageAtOffset(this.pageShells.length,horizontal?viewport.left:viewport.top,i=>{
        const bounds=this.pageShells[i].sheet.getBoundingClientRect();return horizontal?bounds.right:bounds.bottom;
      });
      surface=this.pageShells[index];
    }else{
      surface=this.surfaces.find(s=>s.page===this.page);
      if(this.layout==='spread'&&surface&&!anchorAt(surface.page.id,index,surface.sheet.getBoundingClientRect(),viewport)){
        const other=this.surfaces.find(s=>s!==surface);
        if(other){surface=other;index=this.book.pages.indexOf(other.page);}
      }
    }
    if(!surface||index<0)return;
    const mark=anchorAt(surface.page.id,index,surface.sheet.getBoundingClientRect(),viewport);
    if(mark)this.readingSample={book:this.book,file:this.file,epoch,mark:{...mark,zoom:this.zoom,...(this.explicitReadingLayout?{layout:this.layout}:{})}};
  }
  private queueReadingSave(){
    if(this.readingSaveFrame!==undefined||this.readingInteractionEpoch!==readingEpoch(this.app)||
       !readingPositionsEnabled(this.app))return;
    this.readingSaveFrame=this.contentEl.win.requestAnimationFrame(()=>{
      this.readingSaveFrame=undefined;
      if(!this.isReadingActive())return;
      this.sampleReadingPosition();
      if(this.readingSaveTimer!==undefined)this.contentEl.win.clearTimeout(this.readingSaveTimer);
      this.readingSaveTimer=this.contentEl.win.setTimeout(()=>{this.readingSaveTimer=undefined;this.flushReadingPosition();},300);
    });
  }
  private flushReadingPosition(handoff=false){
    if(this.readingSaveTimer!==undefined)this.contentEl.win.clearTimeout(this.readingSaveTimer);
    this.readingSaveTimer=undefined;
    if(!readingPositionsEnabled(this.app)||(!handoff&&!this.isReadingActive())||(handoff&&!this.wasActive))return;
    this.sampleReadingPosition();
    const last=this.readingSample;if(!last||last.book!==this.book||last.file!==this.file||
       typeof this.app.vault.getFileByPath==='function'&&this.app.vault.getFileByPath(last.file.path)!==last.file)return;
    const fresh=this.lastUsedReadingPen?.epoch===last.epoch?this.lastUsedReadingPen.draft:undefined;
    const pen=fresh??readingPosition(this.app,last.file.path)?.pen;
    rememberReadingPosition(this.app,last.file.path,{...last.mark,...(pen?{pen}:{})},last.epoch);
    if(fresh)this.lastUsedReadingPen=undefined;
  }
  private resetReadingPosition(){
    if(this.readingRestoreFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.readingRestoreFrame);
    if(this.readingSaveFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.readingSaveFrame);
    if(this.readingSaveTimer!==undefined)this.contentEl.win.clearTimeout(this.readingSaveTimer);
    this.readingRestoreFrame=this.readingSaveFrame=this.readingSaveTimer=undefined;
    this.lastUsedReadingPen=undefined;
    this.readingResume=this.readingSample=this.readingInteractionEpoch=undefined;this.readingScrollQuiet=false;this.readingNew=true;
  }
  private queuePageTracking(){if(this.pageScrollFrame!==undefined||this.layout!=='continuous')return;this.pageScrollFrame=this.contentEl.win.requestAnimationFrame(()=>{this.pageScrollFrame=undefined;this.syncVisiblePage();});}
  private syncVisiblePage(){
    if(this.readingResume||this.readingScrollQuiet)return;
    if(this.closed||!this.valid||this.layout!=='continuous'||!this.stage?.isConnected||this.zoomDrag||this.inlineEditor||this.gesture&&this.gesture.tool!=='hand')return;
    const bounds=this.stage.getBoundingClientRect(),horizontal=this.plugin.settings.scrollDirection==='horizontal';
    let leading=horizontal?bounds.left:bounds.top;
    // The floating tool row hides the strip above the readable page area.
    if(!horizontal&&this.contextRow?.parentElement===this.stage)leading=Math.max(leading,Math.min(bounds.bottom,this.contextRow.getBoundingClientRect().bottom));
    const index=pageAtOffset(this.pageShells.length,leading,i=>{const r=this.pageShells[i].sheet.getBoundingClientRect();return horizontal?r.right:r.bottom;});
    if(index>=0)this.activate(this.pageShells[index].attach());
    this.updateNearbyShells();
  }
  private releaseSurface(s:Surface){s.controller?.abort();s.controller=undefined;s.visible=false;s.backgroundReady=false;s.textZoom=undefined;s.text.removeClass('pb-text-zoom-stale');s.images?.clear();s.paintVersion=(s.paintVersion??0)+1;for(const c of[s.bg,s.ink,s.ui])c.width=c.height=1;s.pdfSvg.replaceChildren();s.pdfSvg.classList.add('pb-vector-hidden');s.vectorInk.clear();if(s.highlightPreview){s.highlightPreview.width=s.highlightPreview.height=1;s.highlightPreview.remove();s.highlightPreview=undefined;}s.memoryNotice?.remove();s.memoryNotice=undefined;s.imageNotice?.remove();s.imageNotice=undefined;this.releaseBlendBackdrop(s);s.text.empty();this.eraserCursorRects.delete(s);}
  private releaseSurfaces(){this.cancelTableDraft();this.clearRulerLength();this.clearInkHover();this.finishViewportZoom(false);if(this.selectionToolsFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.selectionToolsFrame);this.selectionToolsFrame=undefined;for(const s of this.surfaces)this.releaseSurface(s);if(this.pageScrollFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.pageScrollFrame);this.pageScrollFrame=undefined;if(this.repaintFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.repaintFrame);this.repaintFrame=undefined;if(this.previewFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.previewFrame);this.previewFrame=undefined;this.previewWork=undefined;if(this.thumbFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.thumbFrame);this.thumbFrame=undefined;}
  private async pdfTextLayer(s:Surface,zoom=this.zoom,signal=s.controller?.signal){
    const bg=s.page.background!;await this.pdfs.withDocument(bg.resource,this.book,async pdf=>{const page=await pdf.getPage((bg.page??0)+1),vp=page.getViewport({scale:1,rotation:(page.rotate+(s.page.backgroundRotation??0))%360}),content=await page.getTextContent();if(s.epoch!==this.renderEpoch||!s.visible||signal?.aborted)return;
    s.text.empty();s.textZoom=zoom;s.text.removeClass('pb-text-zoom-stale');
    const measure=createEl('canvas').getContext('2d')!;
    const crop=s.page.backgroundCrop??{x:0,y:0,w:1,h:1},scaleX=s.page.width/(vp.width*crop.w),scaleY=s.page.height/(vp.height*crop.h);
    for(const t of content.items){if(!('str'in t)||!t.str)continue;const m=vp.transform,a:unknown[]=t.transform;if(a.length<6||!a.slice(0,6).every(x=>typeof x==='number'&&Number.isFinite(x)))continue;const matrix=a as number[];
      const tx=m[0]*matrix[4]+m[2]*matrix[5]+m[4],ty=m[1]*matrix[4]+m[3]*matrix[5]+m[5];const height=Math.hypot(matrix[2],matrix[3]);
      const span=s.text.createSpan({text:t.str});span.style.left=`${(tx-crop.x*vp.width)*scaleX*zoom}px`;span.style.top=`${(ty-height-crop.y*vp.height)*scaleY*zoom}px`;span.style.fontSize=`${height*zoom*scaleY}px`;
      span.style.fontFamily=content.styles[t.fontName]?.fontFamily??'sans-serif';measure.font=`${height}px ${span.style.fontFamily}`;const width=measure.measureText(t.str).width;if(width)span.style.transform=`scaleX(${t.width/width*scaleX/scaleY})`;
    }
    for(const link of s.page.pdfLinks??[]){const a=s.text.createEl('a',{attr:{href:link.url??'#','aria-label':link.page?t("跳转到 PDF 页面"):link.url??t("PDF 链接")}});a.style.left=`${link.x*zoom}px`;a.style.top=`${link.y*zoom}px`;a.style.width=`${link.w*zoom}px`;a.style.height=`${link.h*zoom}px`;a.onclick=e=>{e.preventDefault();e.stopPropagation();this.activate(s);void this.run(()=>link.page?Promise.resolve(this.goToId(link.page)):this.openLink(link.url??''));};}
    // Put selectable text above the pointer canvas only in reading mode.
    });
  }
  private releaseBlendBackdrop(s:Surface){
    void s.blendBackdrop?.then(c=>{c.width=c.height=1;},()=>{});
    s.blendBackdrop=undefined;s.blendPixels=undefined;s.usesInkBackdrop=false;
  }
  private canvasBlendBackdrop(s:Surface){
    // The PDF may only have a visible vector background. Stock Canvas blend
    // operators need those destination pixels in the same 2D context.
    if(s.memoryNotice||s.bg.width===s.w&&s.bg.height===s.h)return Promise.resolve(s.bg);
    if(!s.blendBackdrop){
      const c=ownerElement(s.sheet.doc,'canvas');c.width=s.w;c.height=s.h;
      const job=this.pdfs.background(c,s.page,this.book,this.renderer,s.w/s.page.width,s.controller?.signal)
        .then(()=>{if(s.blendBackdrop===job)s.blendPixels=c;return c;},error=>{c.width=c.height=1;if(s.blendBackdrop===job)s.blendBackdrop=undefined;throw error;});
      s.blendBackdrop=job;
    }
    return s.blendBackdrop;
  }
  private async paint(s:Surface){
    if(!s.visible||s.ui.width<=1)return;
    const draft=this.widthPreview?.page===s.page&&this.widthPreview.valid()?this.widthPreview:undefined;
    const version=s.paintVersion=(s.paintVersion??0)+1,items=s.page.items.filter(o=>(o.id!==this.inlineEditingId||o.kind==='shape')&&(!o.resolved||this.plugin.settings.showResolved)).map(o=>{
      const display=this.inlineRenderedItem(o);
      return draft?.targets.has(o)?{...display,width:draft.width}:display;
    }),epoch=s.epoch;
    let limited=false;const images:(HTMLImageElement|undefined)[]=[];
    if(Platform.isAndroidApp){
      let pixels=0;const reuse=new Map<string,HTMLImageElement|undefined>(),limit=6_000_000;
      for(const o of items){
        if(epoch!==this.renderEpoch||version!==s.paintVersion||!s.visible||!s.sheet.isConnected)return;
        const id=o.resource;if(!id){images.push(undefined);continue;}
        if(reuse.has(id)){images.push(reuse.get(id));continue;}
        let next:HTMLImageElement|undefined;
        try{const prior=s.images?.get(id),weight=prior?prior.naturalWidth*prior.naturalHeight:await this.renderer.imageWeight(id,this.book);
          if(pixels+weight<=limit){next=prior??await this.renderer.image(id,this.book,weight);pixels+=weight;}else limited=true;
        }catch(error){if(exceedsPdfBudget(error))limited=true;}
        reuse.set(id,next);images.push(next);
      }
    }else images.push(...await Promise.all(items.map(async o=>o.resource?(s.images?.get(o.resource)??this.renderer.image(o.resource,this.book).catch(()=>undefined)):undefined)));
    if(epoch!==this.renderEpoch||version!==s.paintVersion||!s.visible||!s.sheet.isConnected)return;
    if(limited)s.imageNotice??=s.sheet.createDiv({cls:'pb-image-memory-notice',text:t('此页部分图片超出手机预览的内存预算，原图仍保留。')});else{s.imageNotice?.remove();s.imageNotice=undefined;}
    s.images=new Map(items.flatMap((o,i)=>o.resource&&images[i]?[[o.resource,images[i]] as [string,HTMLImageElement]]:[]));
    let vector=false;
    try{if(!Platform.isAndroidApp||!images.some(Boolean))vector=s.vectorInk.paint(items,images,this.book,this.renderer)}catch{/* Fallback to the existing canvas for this page. */}
    if(vector){this.releaseBlendBackdrop(s);s.ink.width=s.ink.height=1;s.vectorInk.el.classList.remove('pb-vector-hidden');}
    else{
      const multiply=items.some(usesMultiply);
      let bg:HTMLCanvasElement|undefined;
      try{
        if(multiply){
          bg=await this.canvasBlendBackdrop(s);
          // The asynchronous PDF vector load may retire the initial raster
          // between acquisition and paint.
          if(bg.width!==s.w||bg.height!==s.h)bg=await this.canvasBlendBackdrop(s);
        }
      }catch(error){if(s.controller?.signal.aborted||!s.visible||epoch!==this.renderEpoch||version!==s.paintVersion)return;throw error;}
      if(epoch!==this.renderEpoch||version!==s.paintVersion||!s.visible||!s.sheet.isConnected)return;
      if(!bg)this.releaseBlendBackdrop(s);
      s.usesInkBackdrop=!!bg;
      s.vectorInk.clear();s.vectorInk.el.classList.add('pb-vector-hidden');
      if(s.ink.width!==s.w)s.ink.width=s.w;if(s.ink.height!==s.h)s.ink.height=s.h;
      const ctx=s.ink.getContext('2d');if(!ctx)throw Error(t('无法创建页面画布，请关闭不需要的笔记本后重试。'));ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,s.w,s.h);if(bg)ctx.drawImage(bg,0,0,s.w,s.h);ctx.scale(s.w/s.page.width,s.h/s.page.height);
      items.forEach((o,i)=>this.renderer.draw(ctx,o,images[i]));
    }
    this.paintUI(s,this.gesture?.surface===s?this.gesture.penPreview:undefined);if(this.writingZoom?.pageId===s.page.id)this.writingZoom.requestRefresh();
  }
  private repaint(){this.queueSelectionTools();if(this.repaintFrame!==undefined)return;this.repaintFrame=this.contentEl.win.requestAnimationFrame(()=>{this.repaintFrame=undefined;const s=this.surfaces.find(s=>s.page.id===this.page.id);if(s)void this.paint(s);});}
  private queuePreview(work:()=>void){this.previewWork=work;if(this.previewFrame!==undefined)return;this.previewFrame=this.contentEl.win.requestAnimationFrame(()=>{this.previewFrame=undefined;const latest=this.previewWork;this.previewWork=undefined;latest?.();});}
  private clearInkHover(){
    this.inkPointer=undefined;
    if(this.inkHoverFrame!==undefined)this.contentEl.win.cancelAnimationFrame(this.inkHoverFrame);
    this.inkHoverFrame=undefined;
    if(this.inkHover)this.inkHover.hidden=true;
  }
  private queueInkHover(){
    if(!this.inkPointer||this.inkHoverFrame!==undefined)return;
    this.inkHoverFrame=this.contentEl.win.requestAnimationFrame(()=>{this.inkHoverFrame=undefined;this.paintInkHover();});
  }
  private paintInkHover(){
    const canvas=this.inkHover,point=this.inkPointer,frame=canvas?.parentElement,host=frame?.parentElement;
    if(!host||!frame||!canvas||!point)return;
    if(this.closed||!this.valid||this.reading||this.sampleColor||this.gesture||this.touches.size||!['pen','eraser','tape'].includes(this.tool)){canvas.hidden=true;return;}
    const hit=canvas.ownerDocument.elementFromPoint(point.clientX,point.clientY);
    const sheet=hit?.matches('.pb-interaction')?hit.closest('.pb-sheet'):null;
    if(!sheet||sheet.classList.contains('is-reading')||!this.stage.contains(sheet)||this.tool==='tape'&&this.surfaces.find(s=>s.sheet===sheet)?.page.locked){canvas.hidden=true;return;}
    const box=sheet.getBoundingClientRect(),base=host.getBoundingClientRect();
    const pageWidth=Number.parseFloat((sheet as HTMLElement).style.getPropertyValue('--pb-page-width'));
    const scale=box.width/pageWidth;
    if(!Number.isFinite(scale)||scale<=0){canvas.hidden=true;return;}
    // A mouse and an unpressed stylus both normally report zero while hovering.
    const pressure=inkPressure(point.pressure&&point.pressure>0?point.pressure:undefined,this.plugin.settings.pressure);
    const eraser=this.tool==='eraser',tape=this.tool==='tape',ratio=this.contentEl.win.devicePixelRatio||1,relevantWidth=eraser?this.eraserSize:this.width;
    const side=tape?Math.ceil(DEFAULT_TAPE_WIDTH*scale):2*Math.ceil((eraser?relevantWidth:2*relevantWidth)*scale+3),bitmap=Math.max(1,Math.ceil(side*ratio));
    const theme=this.uiTheme,bg=theme?.background??'#fff',muted=theme?.muted??'#777';
    const key=JSON.stringify([this.tool,scale,bitmap,tape?this.tapeColor:eraser?[relevantWidth,bg,muted]:[relevantWidth,this.pen,this.color,this.snapshotTip(this.ink),pressure]]);
    if(key!==this.inkHoverKey){
      this.inkHoverKey=key;
      canvas.width=canvas.height=bitmap;
      const ctx=canvas.getContext('2d')!;
      if(!tape)ctx.translate(bitmap/2,bitmap/2);
      ctx.scale(bitmap/side*scale,bitmap/side*scale);
      canvas.toggleClass('pb-tape-hover',tape);
      if(tape)this.renderer.draw(ctx,this.tapeStamp(0,0));
      else if(eraser){
        ctx.strokeStyle=muted;ctx.lineWidth=1/scale;ctx.beginPath();ctx.arc(0,0,relevantWidth,0,2*Math.PI);ctx.stroke();
        ctx.strokeStyle=bg;ctx.lineWidth=.5/scale;ctx.stroke();
      }else{
        // The same brush and pressure path as a fresh mark. Dashed paths
        // need a nonzero segment to render the first cap.
        const samples:Point[]=this.pen==='pencil'||(this.ink.style??'solid')==='solid'?[[0,0,pressure]]:[[0,0,pressure],[.001,0,pressure]];
        this.renderer.draw(ctx,this.inkStroke(samples));
      }
      canvas.setCssProps({'--pb-hover-side':side+'px'});
    }
    const x=point.clientX-(tape?0:side/2),y=point.clientY-(tape?0:side/2),stage=this.stage.getBoundingClientRect();
    const left=stage.left+this.stage.clientLeft,top=stage.top+this.stage.clientTop;
    // Match clipping on paper and at the scrollport while the tip remains
    // outside the scrolling compositor layer. Only its visible part changes.
    const pageClip=clipRect(box,{left,top,right:left+this.stage.clientWidth,bottom:top+this.stage.clientHeight});
    const crop=pageClip&&clipRect(pageClip,{left:x,top:y,right:x+side,bottom:y+side});
    if(!crop){canvas.hidden=true;return;}
    frame.setCssProps({'--pb-hover-frame-x':(crop.left-base.left)+'px','--pb-hover-frame-y':(crop.top-base.top)+'px',
      '--pb-hover-frame-width':(crop.right-crop.left)+'px','--pb-hover-frame-height':(crop.bottom-crop.top)+'px'});
    canvas.setCssProps({'--pb-hover-x':(x-crop.left)+'px','--pb-hover-y':(y-crop.top)+'px'});
    canvas.hidden=false;
  }
  private repaintEraserRegion(s:Surface,x:number,y:number,w:number,h:number){
    const epoch=s.epoch,scale=s.w/s.page.width;
    if(epoch!==this.renderEpoch||!s.sheet.isConnected)return;
    if(!s.vectorInk.el.classList.contains('pb-vector-hidden')){this.repaint();return;}
    const bg=s.usesInkBackdrop?(s.bg.width===s.w&&s.bg.height===s.h?s.bg:s.blendPixels):undefined;
    if(s.usesInkBackdrop&&!bg){this.repaint();return;}
    const sy=s.h/s.page.height,ctx=s.ink.getContext('2d')!;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(x*scale,y*sy,w*scale,h*sy);
    ctx.save();ctx.setTransform(scale,0,0,sy,0,0);ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();if(bg)ctx.drawImage(bg,0,0,s.page.width,s.page.height);
    s.page.items.forEach(o=>{const a=o.rotation*Math.PI/180,rw=(Math.abs(o.w*Math.cos(a))+Math.abs(o.h*Math.sin(a)))/2,rh=(Math.abs(o.w*Math.sin(a))+Math.abs(o.h*Math.cos(a)))/2,cx=o.x+o.w/2,cy=o.y+o.h/2,pad=(o.width??2)*8;if(cx+rw+pad<x||cx-rw-pad>x+w||cy+rh+pad<y||cy-rh-pad>y+h)return;if((o.id!==this.inlineEditingId||o.kind==='shape')&&(!o.resolved||this.plugin.settings.showResolved))this.renderer.draw(ctx,this.inlineRenderedItem(o),o.resource?s.images?.get(o.resource)??this.renderer.cachedImage(o.resource):undefined);});ctx.restore();if(this.writingZoom?.pageId===s.page.id)this.writingZoom.requestRefresh();
  }
  private bounds(objects=this.page.items.filter(o=>this.selection.has(o.id))){if(!objects.length)return null;const x=Math.min(...objects.map(o=>o.x)),y=Math.min(...objects.map(o=>o.y)),right=Math.max(...objects.map(o=>o.x+o.w)),bottom=Math.max(...objects.map(o=>o.y+o.h));return{x,y,w:right-x,h:bottom-y};}
  private isRulerSelected(){
    const pick=this.rulerSelection;
    return !!pick&&this.rulerShown&&this.rulerPage?.guide===pick.guide&&pick.tool===this.tool&&pick.page===this.page&&!this.reading;
  }
  private pickRuler(surface:Surface,guide:Ruler){
    if(guide!==this.activeRuler(surface)||!surface.sheet.isConnected||this.isRulerSelected())return;
    this.rulerSelection={guide,page:this.page,tool:this.tool};this.syncRulerSelection();
  }
  private syncRulerSelection(){
    const selected=this.isRulerSelected();
    if(!selected)this.rulerSelection=undefined;
    if(this.deleteRulerButton?.isConnected)this.deleteRulerButton.hidden=!selected;
    this.writingZoom?.setRulerSelected(selected&&this.writingZoom.pageId===this.rulerPage?.id);
    for(const s of this.surfaces){
      const ruler=s.sheet.querySelector('.pb-ruler');if(!ruler)continue;
      const on=selected&&this.rulerPage?.id===s.page.id;
      ruler.classList.toggle('pb-ruler-selected',on);
      ruler.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(on)));
    }
  }
  private clearRulerSelection(){
    if(!this.rulerSelection)return;
    this.rulerSelection=undefined;this.syncRulerSelection();
  }
  private removeRuler(){
    this.rulerShown=false;this.rulerPage=this.rulerSelection=undefined;
    this.writingZoom?.setRuler(undefined);
    this.syncRuler();this.drawContext();
  }
  private toggleRuler(){
    if(this.gesture)return;
    if(this.rulerShown){this.removeRuler();return;}
    const lens=this.writingZoom;
    const stage=clientClip(this.stage),root=clientClip(this.root);
    let port=stage&&root&&clipRect(stage,root);
    if(port)port=clipRect(port,viewportRect(this.contentEl.win));
    if(port&&this.contextRow?.parentElement===this.stage){
      // In the floating arrangement, the tools cover the upper page strip.
      const cover=this.contextRow.getBoundingClientRect();
      if(cover.left<port.right&&cover.right>port.left&&cover.top<port.bottom&&cover.bottom>port.top)
        port=clipRect(port,{...port,top:cover.bottom});
    }
    const paper=lens?.visiblePaperWindow(),active=this.surfaces.find(s=>s.page.id===this.page.id);
    const source=paper?this.surfaces.find(s=>s.page.id===lens?.pageId&&s.sheet.isConnected):undefined;
    const hit=source&&paper?{sheet:source,area:paper}:port?visibleSheet(port,this.surfaces.filter(s=>s.sheet.isConnected)
      .map(s=>({sheet:s,bounds:s.sheet.getBoundingClientRect(),width:s.page.width,height:s.page.height})),active):undefined;
    const guide=hit&&rulerInViewport(hit.sheet.page.width,hit.sheet.page.height,hit.area);
    if(hit&&guide){this.rulerShown=true;this.rulerPage={id:hit.sheet.page.id,guide};}
    this.syncRuler();this.drawContext();
  }
  private activeRuler(s:Surface){
    if(!this.rulerShown||this.rulerPage?.id!==s.page.id||!['pen','shape'].includes(this.tool)||this.reading)return;
    return this.rulerPage.guide;
  }
  private syncRuler(){
    for(const s of this.surfaces){
      const guide=this.activeRuler(s);
      if(guide&&!s.sheet.querySelector('.pb-ruler')){
        this.rulerRefresh.set(s.sheet,mountRuler(s.sheet,guide,s.page.width,s.page.height,current=>{
          if(this.rulerAngleInput?.isConnected)this.rulerAngleInput.value=String(Math.round((rulerGeometry(current)?.degrees??0)*1000)/1000);
          if(this.writingZoom?.pageId===s.page.id)this.writingZoom.setRuler(current);
        },()=>!!this.gesture,()=>this.pickRuler(s,guide)));
      }
      else if(!guide){s.sheet.querySelector('.pb-ruler')?.remove();this.rulerRefresh.delete(s.sheet);}
      if(this.writingZoom?.pageId===s.page.id)this.writingZoom.setRuler(guide);
    }
    this.syncRulerSelection();
  }
  private cancelPolygon(){
    const id=this.polygon?.id;this.polygon=undefined;
    const s=this.surfaces.find(s=>s.page.id===id);if(s)this.paintUI(s);
  }
  private finishPolygon(){
    const polygon=this.polygon;
    if(!polygon||polygon.vertices.length<3||polygon.id!==this.page.id)return;
    this.polygon=undefined;this.selectPath(this.page,polygon.vertices);
    this.repaint();this.updateSelectionBar();
  }
  private lassoModes(){return [['free',t("手绘套索"),ICONS.lasso],['rectangle',t("矩形框选"),SELECTION_ICONS.box],['polygon',t("多边形套索"),SELECTION_ICONS.polygon]] as const;}
  private currentLassoMode(){
    const modes=this.lassoModes();
    return modes.find(([id])=>id===this.lassoMode)??modes[0];
  }
  private updateLassoToolbarButton(button:HTMLButtonElement){
    const [,label,glyph]=this.currentLassoMode(),title=t('套索类型：{0}',label),hint=shortcutHint('lasso');
    button.querySelector('path')?.setAttribute('d',glyph);
    button.setAttribute('aria-label',title);
    button.title=hint?t('{0}（{1}）',title,hint):title;
  }
  private drawLassoControls(parent:HTMLElement){
    const modes=this.lassoModes(),current=this.currentLassoMode();
    const modesButton=this.button(parent,'',t('套索类型：{0}',current[1]),()=>popover(modesButton,(panel,close)=>{
      panelHeader(panel,t("套索类型"),close);
      for(const [id,label,glyph] of modes){
        const choice=row(panel,label,()=>{close();void this.run(()=>this.changeLassoMode(id));},id===this.lassoMode?'✓':'');
        choice.prepend(pathIcon(choice,glyph,19));
        choice.setAttribute('aria-pressed',String(id===this.lassoMode));
      }
      row(panel,t("选择所有符合筛选的对象"),()=>{close();void this.run(()=>this.executeShortcut('select-all',false,this.root));});
    }),true);
    modesButton.title=t("套索类型");modesButton.setAttribute('aria-haspopup','dialog');modesButton.setAttribute('data-pb-lasso-type','');
    pathIcon(modesButton,current[2],21);dropdownIcon(modesButton);
    const count=lassoKinds.filter(([kind])=>(this.plugin.settings.lassoFilters??defaultLassoFilters)[kind]).length;
    const filters=this.button(parent,'','套索对象筛选',()=>this.lassoFilterPanel(filters),count<lassoKinds.length);
    pathIcon(filters,SELECTION_ICONS.filter,21);
    const snap=this.button(parent,'','移动吸附',()=>popover(snap,(panel,close)=>{
      panelHeader(panel,t("移动吸附"),close);
      const refresh=()=>{const on=this.snapGrid||this.snapObjects;snap.toggleClass('is-active',on);snap.setAttribute('aria-pressed',String(on));};
      toggle(panel,t("页面网格"),this.snapGrid,v=>{this.snapGrid=v;refresh();});
      toggle(panel,t("对象边缘与中心"),this.snapObjects,v=>{this.snapObjects=v;refresh();});
    }),this.snapGrid||this.snapObjects);
    pathIcon(snap,SELECTION_ICONS.snap,21);
  }

  private async changeLassoMode(mode:LassoMode){
    if(this.lassoMode===mode)return;
    this.cancelPolygon();
    await this.finishGesture(false);
    this.plugin.settings.lassoMode=mode;
    this.drawContext();
    this.contextEl?.querySelector<HTMLElement>('[data-pb-lasso-type]')?.focus({preventScroll:true});
    await this.plugin.saveSettings();
  }
  private lassoFilterPanel(anchor:HTMLElement){
    popover(anchor,(panel,close)=>{
      panelHeader(panel,t("套索对象筛选"),()=>{close();anchor.focus({preventScroll:true});});
      panel.createEl('p',{cls:'pb-lasso-filter-hint',text:t("组合仍是一个整体。包含已排除类型的组合不会被选中。")});
      const current=this.plugin.settings.lassoFilters??defaultLassoFilters;
      const filterSection=section(panel);
      for(const [kind,label] of lassoKinds)toggle(filterSection,t(label),current[kind],enabled=>{
        const previous=this.plugin.settings.lassoFilters??defaultLassoFilters;
        if(previous[kind]===enabled)return;
        this.plugin.settings.lassoFilters={...previous,[kind]:enabled};
        // Previously selected objects may now be ineligible, including a whole
        // mixed group. Restart the pending region rather than moving old IDs.
        this.cancelPolygon();this.selection.clear();this.repaint();
        const count=lassoKinds.filter(([key])=>this.plugin.settings.lassoFilters[key]).length;
        anchor.title=count===lassoKinds.length?t("套索对象筛选"):t("套索对象筛选（{0}/{1}）",count,lassoKinds.length);
        anchor.toggleClass('is-active',count<lassoKinds.length);
        anchor.setAttribute('aria-pressed',String(count<lassoKinds.length));
        this.drawSelectionActions();
        void this.run(()=>this.plugin.saveSettings());
      });
    });
  }
  private selectPath(page:Page,points:Point[],tap=false){
    this.bendEdit=undefined;
    const p=points[0],items=tap&&p?page.items.filter(o=>!validConnector(o.connector)||!connectorItemPath(o)||connectorHit(o,[p[0],p[1]],5/this.zoom)):page.items;
    this.selection=lassoSelection(items,points,this.plugin?.settings.lassoFilters??defaultLassoFilters,tap?5/this.zoom:undefined);
  }
  private polygonPoint(s:Surface,p:Point){
    if(this.polygon?.id!==s.page.id)this.polygon={id:s.page.id,vertices:[]};
    const v=this.polygon.vertices,first=v[0],last=v.at(-1);
    if(first&&v.length>=3&&Math.hypot(p[0]-first[0],p[1]-first[1])*this.zoom<=12){this.finishPolygon();return;}
    if(!last||Math.hypot(p[0]-last[0],p[1]-last[1])*this.zoom>3)v.push(p);
    this.paintUI(s);this.updateSelectionBar();
  }
  private selectionLayout(anchor:HTMLElement){
    popover(anchor,(panel,close)=>{
      panelHeader(panel,t("对齐与分布"),close);
      const opts=[['x','min',t("左对齐")],['x','center',t("水平居中")],['x','max',t("右对齐")],['y','min',t("顶对齐")],['y','center',t("垂直居中")],['y','max',t("底对齐")],['x','gap',t("水平等距")],['y','gap',t("垂直等距")]] as const;
      for(const [axis,mode,label] of opts)row(panel,label,()=>{
        if(this.page.locked)return;
        const moves=layoutSelection(movableUnits(this.page.items,this.selection),axis,mode);
        if(!moves.size)return;
        const before=this.snapshot();
        for(const [o,delta] of moves)o[axis]+=delta;
        close();this.changed(before);this.repaint();this.drawSidebar();
      });
    });
  }
  private currentConnectorLayout(o:Item){
    const data=o.connector;if(!validConnector(data))return;
    // Only the two endpoints of the active wire are needed.
    const items=this.page.items.filter(v=>v.id===data.from.itemId||v.id===data.to.itemId);
    return connectorLayout(o,new Map(items.map(v=>[v.id,v])));
  }
  private addConnectorBend(o:Item,p:[number,number],tolerance:number){
    const mode=this.bendEdit,layout=this.currentConnectorLayout(o);
    if(mode?.id!==o.id||!layout||!o.connector||this.page.locked||o.locked)return false;
    const next=addBend(o,layout,p,tolerance);if(!next)return false;
    const before=this.snapshot();o.connector.bends=next.bends;mode.index=next.index;this.changed(before);this.repaint();return true;
  }
  private addDefaultConnectorBend(o:Item){
    const layout=this.currentConnectorLayout(o);if(!layout)return;
    let longest=0,p:[number,number]|undefined;
    for(let i=2;i<layout.points.length-1;i++){
      const a=layout.points[i-1],b=layout.points[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const mid:[number,number]=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      if(len>longest&&layout.handles.every(([x,y])=>Math.hypot(x-mid[0],y-mid[1])>1)){longest=len;p=mid;}
    }
    if(p)this.addConnectorBend(o,p,2);
  }
  private removeConnectorBend(o:Item){
    const mode=this.bendEdit,data=o.connector,i=mode?.index;
    if(mode?.id!==o.id||i===undefined||!data?.bends?.[i]||this.page.locked||o.locked)return;
    const before=this.snapshot(),next=data.bends.filter((_,j)=>i!==j);data.bends=next.length?next:undefined;mode.index=undefined;this.changed(before);this.repaint();
  }
  private async moveSelectedConnectorBend(o:Item){
    const state=this.bendEdit,index=state?.index,data=o.connector,current=data?.bends?.[index??-1];
    if(state?.id!==o.id||index===undefined||!data||!current)return;
    const page=this.page,book=this.book,controls=await form(this.app,t("移动选定折点"),[
      {key:'x',name:t("水平偏移变化（页面单位）"),value:'0'},{key:'y',name:t("垂直偏移变化（页面单位）"),value:'0'},
    ]);
    if(!controls||this.book!==book||this.page!==page||page.locked||o.locked||!page.items.includes(o)||this.bendEdit!==state||state.index!==index||o.connector!==data||data.bends?.[index]!==current)return;
    if(!controls.x.trim()||!controls.y.trim())return;
    const delta:[number,number]=[Number(controls.x),Number(controls.y)],limit=Math.max(page.width,page.height)*2,next=changedBend(data,index,delta);
    if(!next||Math.max(Math.abs(next[index][0]),Math.abs(next[index][1]))>limit){new Notice(t("请输入有效的折点偏移"));return;}
    if(!Math.hypot(...delta))return;
    const before=this.snapshot();data.bends=next;this.changed(before);this.repaint();
  }
  private leaveQuickDiagram(){this.quickMode=false;this.quickTarget=undefined;this.quickControls?.remove();this.quickControls=undefined;}
  private diagramTargetAt(page:Page,x:number,y:number){
    return [...page.items].reverse().find(o=>o.kind==='shape'&&!o.connector&&!o.resolved&&contains(o,x,y)&&diagramPorts(o).length);
  }
  private renderQuickDiagram(surface:Surface){
    this.quickControls?.remove();this.quickControls=undefined;
    const page=surface.page,state=this.quickTarget;
    if(!this.quickMode||this.tool!=='shape'||this.reading||page.locked||state?.page!==page||page!==this.page)return;
    const source=page.items.find(o=>o.id===state.id);if(!source)return;
    const layer=surface.sheet.createDiv({cls:'pb-diagram-sides',attr:{role:'group','aria-label':t("快速连接图形方向")}});
    this.quickControls=layer;
    layer.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.quickTarget=undefined;layer.remove();this.quickControls=undefined;}});
    for(const port of diagramPorts(source)){
      const b=layer.createEl('button',{cls:'pb-diagram-side',attr:{type:'button','aria-label':t("从{0}连接新图形",t(port.label)),title:t("从{0}连接新图形",t(port.label)),'data-pb-side':port.side}});
      b.setCssProps({left:`${port.point[0]/page.width*100}%`,top:`${port.point[1]/page.height*100}%`});
      b.createSpan({text:'+'});
      b.addEventListener('pointerdown',e=>e.stopPropagation());
      b.addEventListener('click',e=>{e.stopPropagation();const identity=this.quickTarget;popover(b,(panel,close)=>{
        panelHeader(panel,t("在{0}新建图形",t(port.label)),close);
        for(const {type,label} of DIAGRAM_SHAPES)row(panel,t(label),()=>{close();if(this.quickTarget===identity)this.commitQuickDiagram(surface,source,port.side,type);});
      });});
    }
  }
  private commitQuickDiagram(surface:Surface,source:Item,side:DiagramSide,shape:DiagramShape){
    const page=surface.page,state=this.quickTarget;
    if(!this.quickMode||this.tool!=='shape'||this.reading||state?.page!==page||page!==this.page||state.id!==source.id||page.locked||!page.items.includes(source))return;
    const plan=planQuickDiagram(page,source,side,shape);
    if(!plan){new Notice(t("这一侧没有足够的空间，试试另一侧。"));return;}
    const next:Item={...item('shape',plan.x,plan.y,plan.w,plan.h,this.color),shape,width:this.width,strokeStyle:this.ink.style};
    setShapeFill(next,this.shapeDraftFill());
    const from=plan.port.end,to={...plan.to,itemId:next.id},axis=plan.port.vector[0]?'y':'x';
    const link:Item={...item('shape',0,0,1,1,this.color),shape:'polyline',width:this.width,strokeStyle:this.ink.style,connector:{from,to,axis,offset:0}};
    if(!refreshConnector(link,new Map([[source.id,source],[next.id,next]])))return;
    const before=this.snapshot();page.items.push(next,link);this.quickTarget={page,id:next.id};this.changed(before);this.renderQuickDiagram(surface);this.repaint();this.drawSidebar();
  }
  private async adjustConnector(o:Item){
    const page=this.page,book=this.book,data=o.connector;if(!data||o.locked||page.locked)return;
    const controls=await form(this.app,t("调整连接线折段"),[{key:'offset',name:data.axis==='x'?t("横向偏移（页面单位）"):t("纵向偏移（页面单位）"),value:String(Math.round(data.offset*1000)/1000)}]);
    if(!controls||this.book!==book||this.page!==page||page.locked||o.locked||!page.items.includes(o)||o.connector!==data||!this.selection.has(o.id))return;
    const offset=Number(controls.offset),limit=Math.max(page.width,page.height)*2;
    if(!controls.offset.trim()||!Number.isFinite(offset)||Math.abs(offset)>limit){new Notice(t("请输入页面范围内的有效偏移量"));return;}
    if(offset===data.offset)return;
    const before=this.snapshot();data.offset=offset;this.changed(before);this.repaint();
  }
  private selectedConnector(){
    if(this.selection.size!==1)return;
    return this.page.items.find(o=>this.selection.has(o.id)&&validConnector(o.connector)&&connectorItemPath(o));
  }
  private selectionFrame():SelectionFrame|null{
    const objects=this.page.items.filter(o=>this.selection.has(o.id));if(!objects.length)return null;
    const key=this.page.id+':'+objects.map(o=>o.id).sort().join(',');if(key!==this.selectionKey){this.selectionKey=key;this.selectionAngle=objects.length===1?objects[0].rotation*Math.PI/180:0;}
    const angle=objects.length===1?objects[0].rotation*Math.PI/180:this.selectionAngle,c=Math.cos(angle),s=Math.sin(angle),points:number[][]=[];
    for(const o of objects){const a=o.rotation*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a);for(const x of[-o.w/2,o.w/2])for(const y of[-o.h/2,o.h/2]){const px=o.x+o.w/2+x*ca-y*sa,py=o.y+o.h/2+x*sa+y*ca;points.push([px*c+py*s,-px*s+py*c]);}}
    const left=Math.min(...points.map(p=>p[0])),right=Math.max(...points.map(p=>p[0])),top=Math.min(...points.map(p=>p[1])),bottom=Math.max(...points.map(p=>p[1])),x=(left+right)/2,y=(top+bottom)/2;
    return{cx:x*c-y*s,cy:x*s+y*c,w:right-left,h:bottom-top,angle};
  }
  private framePoint(pt:Point,f:SelectionFrame){const x=pt[0]-f.cx,y=pt[1]-f.cy;return{x:x*Math.cos(f.angle)+y*Math.sin(f.angle),y:-x*Math.sin(f.angle)+y*Math.cos(f.angle)};}
  private selectionHit(pt:Point,f:SelectionFrame):'resize'|'rotate'|'move'|undefined{
    const p=this.framePoint(pt,f),r=14/this.zoom;
    if(resizeHandleAt(f,[pt[0],pt[1]],false,r))return'resize';
    if(Math.hypot(p.x,p.y-f.h/2-28/this.zoom)<r)return'rotate';
    if(Math.abs(p.x)<=f.w/2&&Math.abs(p.y)<=f.h/2)return'move';
  }
  private clearRulerLength(){
    this.rulerLengthLabel?.remove();this.rulerLengthLabel=undefined;
    this.writingZoom?.setRulerStrokeLength();
  }
  private paintRulerLength(s:Surface){
    const g=this.gesture;
    if(!g?.ruler||g.surface!==s||!s.sheet.isConnected||!s.visible)return;
    const length=g.tool==='pen'?(g.rulerLength??=new RulerStrokeLength()).update(g.points,g.ruler):Math.hypot(g.last[0]-g.start[0],g.last[1]-g.start[1]);
    if(g.zoomInput){if(this.writingZoom?.pageId===s.page.id)this.writingZoom.setRulerStrokeLength(length);}
    else this.rulerLengthLabel=showRulerStrokeLength(this.stage.closest<HTMLElement>('.pb-workspace')??this.root,length,this.rulerLengthLabel);
  }
  private paintUI(s:Surface,preview?:Item,polygon?:Point[],cursor?:Point){
    this.paintRulerLength(s);
    if(this.uiTheme?.root!==this.root){const theme=getComputedStyle(this.root);this.uiTheme={root:this.root,accent:theme.getPropertyValue('--interactive-accent').trim(),background:theme.getPropertyValue('--background-primary').trim(),muted:theme.getPropertyValue('--text-muted').trim()};}const {accent,background,muted}=this.uiTheme;
    const heldGesture=this.gesture?.surface===s&&this.gesture.holdShape?this.gesture:undefined;
    if(this.gesture?.surface===s&&this.gesture.tapePreview)preview=this.gesture.tapePreview;
    const held=heldGesture?.holdMarker;
    if(heldGesture&&heldGesture.snapped){
      preview=heldGesture.snapped;
      // Capture the rendered pose; never recompute a different one on lift.
      heldGesture.heldShown=preview;
    }
    if(this.writingZoom?.pageId===s.page.id)this.writingZoom.preview(preview,held);
    if(!s.visible||s.ui.width<=1)return;const overlay=s.page===this.page&&this.selection.size>0,ratio=(s.w/s.page.width)/this.zoom;
    let offsetX=0,offsetY=0;
    if(overlay){
      if(s.ui.parentElement!==this.stage)this.stage.appendChild(s.ui);
      const sheet=s.sheet.getBoundingClientRect(),stage=this.stage.getBoundingClientRect();offsetX=sheet.left-stage.left-this.stage.clientLeft;offsetY=sheet.top-stage.top-this.stage.clientTop;
      Object.assign(s.ui.style,{position:'absolute',left:`${this.stage.scrollLeft}px`,top:`${this.stage.scrollTop}px`,right:'auto',bottom:'auto',width:`${this.stage.clientWidth}px`,height:`${this.stage.clientHeight}px`,zIndex:'5'});
      const w=Math.round(this.stage.clientWidth*ratio),h=Math.round(this.stage.clientHeight*ratio);if(s.ui.width!==w)s.ui.width=w;if(s.ui.height!==h)s.ui.height=h;
    }else{
      if(s.ui.parentElement!==s.sheet)s.sheet.appendChild(s.ui);
      Object.assign(s.ui.style,{position:'absolute',left:'0',top:'0',right:'',bottom:'',width:'100%',height:'100%',zIndex:''});
      if(s.ui.width!==s.w)s.ui.width=s.w;if(s.ui.height!==s.h)s.ui.height=s.h;
    }
    if(preview&&usesMultiply(preview)){
      // This surface carries just one in-progress highlight, not the pointer
      // or selection UI. CSS blends it with the real sheet underneath.
      if(!s.highlightPreview){
        s.highlightPreview=createEl('canvas',{cls:'pb-highlight-preview'});
        s.sheet.insertBefore(s.highlightPreview,s.ui.parentElement===s.sheet?s.ui:null);
      }
      const ink=s.highlightPreview;
      if(ink.width!==s.w)ink.width=s.w;if(ink.height!==s.h)ink.height=s.h;
      const live=ink.getContext('2d')!;
      live.setTransform(1,0,0,1,0,0);live.clearRect(0,0,s.w,s.h);live.scale(s.w/s.page.width,s.h/s.page.height);
      this.renderer.draw(live,preview);preview=undefined;
    }else if(s.highlightPreview){s.highlightPreview.remove();s.highlightPreview.width=s.highlightPreview.height=1;s.highlightPreview=undefined;}
    const ctx=s.ui.getContext('2d');if(!ctx)return;
    if(!this.reading&&(this.gesture?.tool==='eraser'||!this.gesture&&['pen','eraser'].includes(this.tool))&&!overlay&&!preview&&!polygon&&!this.laserTrail){
      // Idle brush/eraser tips are painted outside the scrolling sheet.
      if(this.gesture?.tool!=='eraser')cursor=undefined;
      else cursor??=this.hover?.surface===s?this.hover.point:undefined;
      const old=this.eraserCursorRects.get(s),pixelScale=ratio*this.zoom,visualRadius=(this.gesture?.tool??this.tool)==='eraser'?this.eraserSize:Math.max(this.width/2,2/this.zoom),pad=(visualRadius+4/this.zoom)*pixelScale;
      const current=cursor?{x:cursor[0]*pixelScale-pad,y:cursor[1]*pixelScale-pad,w:pad*2,h:pad*2}:undefined;
      ctx.setTransform(1,0,0,1,0,0);
      if(!old)ctx.clearRect(0,0,s.ui.width,s.ui.height);
      else{if(old)ctx.clearRect(old.x,old.y,old.w,old.h);if(current)ctx.clearRect(current.x,current.y,current.w,current.h);}
      this.eraserCursorRects.set(s,current??{x:0,y:0,w:0,h:0});
      if(current&&cursor){ctx.setTransform(ratio,0,0,ratio,0,0);ctx.scale(this.zoom,this.zoom);ctx.strokeStyle=muted;ctx.lineWidth=1/this.zoom;ctx.beginPath();ctx.arc(cursor[0],cursor[1],visualRadius,0,Math.PI*2);ctx.stroke();ctx.strokeStyle=background;ctx.lineWidth=.5/this.zoom;ctx.stroke();}
      return;
    }
    this.eraserCursorRects.delete(s);ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,s.ui.width,s.ui.height);ctx.scale(ratio,ratio);ctx.translate(offsetX,offsetY);ctx.scale(this.zoom,this.zoom);
    if(preview)this.renderer.draw(ctx,preview);
    if(held){ctx.save();ctx.lineWidth=1.5/this.zoom;ctx.strokeStyle=accent;ctx.fillStyle=background;ctx.beginPath();ctx.arc(held[0],held[1],5/this.zoom,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();}
    const contour=s.page===this.page?this.currentContour():undefined;
    if(contour){ctx.save();ctx.strokeStyle=accent;ctx.fillStyle=background;ctx.lineWidth=1.5/this.zoom;for(const [x,y] of contourWorldNodes(contour)){ctx.beginPath();ctx.arc(x,y,5/this.zoom,0,Math.PI*2);ctx.fill();ctx.stroke();}ctx.restore();}
    if(this.quickMode&&this.quickTarget?.page===s.page&&this.quickControls?.parentElement!==s.sheet)this.renderQuickDiagram(s);
    const attached=s.page===this.page&&this.tool==='lasso'?this.selectedConnector():undefined;
    const bend=this.bendEdit;
    if(attached&&bend?.id===attached.id&&!s.page.locked&&!attached.locked){
      const nodes=connectorHandles(attached);
      ctx.save();ctx.strokeStyle=accent;ctx.fillStyle=background;ctx.lineWidth=1.5/this.zoom;
      nodes.forEach(([x,y],i)=>{ctx.beginPath();ctx.arc(x,y,5/this.zoom,0,Math.PI*2);ctx.fillStyle=i===bend.index?accent:background;ctx.fill();ctx.stroke();});
      const path=connectorItemPath(attached),preview=this.gesture?.surface===s?this.gesture.connectorAnchor?.hit:undefined;
      if(path){
        ctx.fillStyle=background;
        for(const [x,y] of [path[0],path.at(-1)!]){const h=5/this.zoom;ctx.beginPath();ctx.rect(x-h,y-h,h*2,h*2);ctx.fill();ctx.stroke();}
      }
      if(preview){ctx.fillStyle=accent;ctx.beginPath();ctx.arc(preview[0],preview[1],5/this.zoom,0,Math.PI*2);ctx.fill();}

      ctx.restore();
    }
    const attachedPath=attached&&connectorItemPath(attached);
    if(attached?.connector&&bend?.id!==attached.id&&!attached.connector.bends?.length&&!attached.locked&&!s.page.locked&&attachedPath){
      const [x,y]=foldedHandle(attachedPath),wide=attached.connector.axis==='y';
      ctx.save();ctx.strokeStyle=accent;ctx.fillStyle=background;ctx.lineWidth=1.5/this.zoom;
      ctx.beginPath();ctx.roundRect(x-(wide?8:4)/this.zoom,y-(wide?4:8)/this.zoom,(wide?16:8)/this.zoom,(wide?8:16)/this.zoom,3/this.zoom);ctx.fill();ctx.stroke();ctx.restore();
    }
    if(!contour&&!attached&&s.page.id===this.page.id&&this.selection.size){const f=this.selectionFrame();if(f){ctx.save();ctx.translate(f.cx,f.cy);ctx.rotate(f.angle);ctx.strokeStyle=accent;ctx.lineWidth=1.5/this.zoom;ctx.setLineDash([5/this.zoom,4/this.zoom]);ctx.strokeRect(-f.w/2,-f.h/2,f.w,f.h);ctx.setLineDash([]);ctx.fillStyle=background;for(const h of resizeHandles(f)){ctx.beginPath();const mark=selectionHandleMark(f.w,f.h,this.zoom,h.x,h.y);if(mark.kind==='dot')ctx.arc(h.x,h.y,mark.radius,0,Math.PI*2);else ctx.rect(h.x-mark.width/2,h.y-mark.height/2,mark.width,mark.height);ctx.fill();ctx.stroke();}const y=f.h/2+28/this.zoom;ctx.beginPath();ctx.moveTo(0,f.h/2);ctx.lineTo(0,y-11/this.zoom);ctx.stroke();ctx.beginPath();ctx.arc(0,y,11/this.zoom,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.translate(-8/this.zoom,y-8/this.zoom);ctx.scale(16/256/this.zoom,16/256/this.zoom);ctx.fillStyle=accent;ctx.fill(new Path2D(SELECTION_ICONS.rotateHandle));ctx.restore();}}
    if(this.tool==='shape'&&this.connectorMode&&!s.page.locked){
      const pointer=cursor??(this.hover?.surface===s?this.hover.point:undefined),active=this.gesture?.surface===s?this.gesture.connectorDraw?.end:undefined,start=active??(this.connectorStart?.page===s.page?this.connectorStart.end:undefined);
      const from=start&&connectorPort(s.page.items.find(o=>o.id===start.itemId),start),a=from?.point,hit=pointer&&snapConnector(s.page.items,[pointer[0],pointer[1]],14/this.zoom,start?.itemId);
      const b=hit?.point??(active&&pointer?[pointer[0],pointer[1]] as [number,number]:undefined);
      ctx.save();ctx.strokeStyle=accent;ctx.fillStyle=background;ctx.lineWidth=1.5/this.zoom;
      if(a&&b){
        const to=hit&&connectorPort(s.page.items.find(o=>o.id===hit.end.itemId),hit.end);
        const route=connectorPath(a,b,Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?'y':'x',0,from?.lead,to?.lead);
        ctx.beginPath();ctx.moveTo(...route[0]);for(const p of route.slice(1))ctx.lineTo(...p);ctx.stroke();
      }
      for(const xy of [a,hit?.point])if(xy){ctx.beginPath();ctx.arc(xy[0],xy[1],5/this.zoom,0,Math.PI*2);ctx.fill();ctx.stroke();}
      ctx.restore();
    }
    if(!polygon&&this.polygon?.id===s.page.id){
      const v=this.polygon.vertices;
      const near=cursor??(this.hover?.surface===s?this.hover.point:undefined);
      polygon=near?[...v,near]:v;
      if(v.length){ctx.beginPath();ctx.arc(v[0][0],v[0][1],6/this.zoom,0,Math.PI*2);ctx.fillStyle=accent;ctx.fill();}
    }
    if(this.gesture?.tool==='table'&&this.gesture.surface===s){
      const f=this.tableFrame(this.gesture);if(f){
        polygon=rectangularPath([f.x,f.y,.5],[f.x+f.w,f.y+f.h,.5],true);
        const {rows,columns}=this.tableDimensions;
        ctx.save();ctx.strokeStyle=accent;ctx.lineWidth=1/this.zoom;ctx.globalAlpha*=.55;ctx.beginPath();
        for(let c=1;c<columns;c++){const x=f.x+f.w*c/columns;ctx.moveTo(x,f.y);ctx.lineTo(x,f.y+f.h);}
        for(let r=1;r<rows;r++){const y=f.y+f.h*r/rows;ctx.moveTo(f.x,y);ctx.lineTo(f.x+f.w,y);}
        ctx.stroke();ctx.restore();
      }
    }
    if(polygon?.length){ctx.beginPath();ctx.moveTo(polygon[0][0],polygon[0][1]);for(const p of polygon)ctx.lineTo(p[0],p[1]);ctx.strokeStyle=accent;ctx.lineWidth=1.5/this.zoom;ctx.setLineDash([5,4]);ctx.stroke();ctx.setLineDash([]);}
    cursor??=this.hover?.surface===s?this.hover.point:undefined;
    if(cursor&&!held&&!this.reading&&this.tool!=='hand'){
      const tool=this.gesture?.tool??this.tool,x=cursor[0],y=cursor[1];ctx.save();ctx.strokeStyle=muted;ctx.lineWidth=1/this.zoom;
      if(tool==='eraser'&&this.gesture){ctx.beginPath();ctx.arc(x,y,this.eraserSize,0,Math.PI*2);ctx.stroke();ctx.strokeStyle=background;ctx.lineWidth=.5/this.zoom;ctx.stroke();}
      else if(tool==='sticky'){this.renderer.draw(ctx,{...item('sticky',x,y,220,140,this.contrast(this.stickyColor)),backgroundColor:this.stickyColor,stickyShape:this.stickyShape,text:t("输入便签文字"),fontSize:18,opacity:.6});}
      else if(tool==='shape'&&this.automaticShape&&!this.gesture){
        // This cursor has the same origin as the held indicator. The native cursor is hidden on paper.
        ctx.beginPath();ctx.arc(x,y,5/this.zoom,0,Math.PI*2);ctx.stroke();}
      else if(tool==='laser'&&!this.gesture){ctx.fillStyle=accent;ctx.beginPath();ctx.arc(x,y,5/this.zoom,0,Math.PI*2);ctx.fill();}
      else if(!this.gesture&&tool!=='lasso'&&tool!=='pen'&&tool!=='eraser'){const path=tool==='shape'?(this.automaticShape?SHAPE_ICONS.auto:SHAPE_ICONS[this.shape==='polygon'?'triangle':this.shape==='polyline'?'line':this.shape]):ICONS[tool as keyof typeof ICONS];if(path){ctx.translate(x+5/this.zoom,y+5/this.zoom);ctx.scale(24/256/this.zoom,24/256/this.zoom);ctx.fillStyle=muted;ctx.fill(new Path2D(path));}}
      ctx.restore();
    }
    if(this.laserTrail?.surface===s){const trail=this.laserTrail,points=trail.points;ctx.save();ctx.globalAlpha=trail.releasedAt===undefined?1:Math.max(0,1-(performance.now()-trail.releasedAt)/1000);ctx.strokeStyle=accent;ctx.fillStyle=accent;ctx.lineWidth=3/this.zoom;ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowColor=accent;ctx.shadowBlur=10/this.zoom;if(this.laserMode==='line'){ctx.beginPath();for(const p of points){if(p.start)ctx.moveTo(p.point[0],p.point[1]);else ctx.lineTo(p.point[0],p.point[1]);}ctx.stroke();}const dots=this.laserMode==='dot'?points:points.filter((p,i)=>i===points.length-1||points[i+1].start);for(const p of dots){ctx.beginPath();ctx.arc(p.point[0],p.point[1],5/this.zoom,0,Math.PI*2);ctx.fill();}ctx.restore();}
  }
  private laserPoint(surface:Surface,point:Point,start=false){
    this.laserTrail=extendLaserTrail(this.laserTrail,surface,point,start,this.laserMode==='dot',performance.now());
    this.animateLaser();
  }
  private animateLaser(){
    if(this.laserFrame!==undefined)return;
    const tick=()=>{const trail=this.laserTrail;if(!trail||!trail.surface.ui.isConnected||this.closed){this.laserTrail=undefined;this.laserFrame=undefined;return;}if(trail.releasedAt!==undefined&&performance.now()-trail.releasedAt>=1000){this.laserTrail=undefined;this.laserFrame=undefined;this.paintUI(trail.surface);return;}this.paintUI(trail.surface);this.laserFrame=trail.releasedAt!==undefined?this.contentEl.win.requestAnimationFrame(tick):undefined;};
    this.laserFrame=this.contentEl.win.requestAnimationFrame(tick);
  }
  private point(e:{clientX:number;clientY:number;pressure?:number},s:Surface,r:ZoomInput['rect']=s.sheet.getBoundingClientRect()):Point{return projectPoint(e,r,s.page.width,s.page.height,this.plugin.settings.pressure);}
  private activate(s:Surface){if(s.page.id===this.page.id)return;this.cancelTableDraft();this.externalScratch?.cancel();if(this.writingZoom){if(this.gesture?.zoomInput)return;this.destroyWritingZoom();this.drawContext();}this.connectorStart=undefined;this.bendEdit=undefined;this.quickTarget=undefined;this.quickControls?.remove();this.quickControls=undefined;const previous=this.surfaces.find(v=>v.page===this.page),hadSelection=this.selection.size>0;this.closePageAudio();this.cancelPolygon();this.index=this.book.pages.indexOf(s.page);this.syncRuler();this.selection.clear();if(hadSelection&&previous?.visible)this.paintUI(previous);if(this.sidebarQuery)this.drawSidebar();else this.syncSidebarActive();this.drawFooter();this.updateSelectionBar();this.syncPageShellHighlight();}
  private scribbleSettings(anchor:HTMLElement){
    popover(anchor,(panel,close)=>{
      panelHeader(panel,t("随手写 · 只在 Penbook 内"),close);
      panel.createEl('p',{text:t("仅在文本工具中使用笔输入。长按打开临时手写区，圈选、删除与插入手势只作用于可验证的文字。只有选定服务后，才会把当前新笔迹送到该服务。其余绘图工具和原生文字输入不变。")});
      const group=section(panel);
      row(group,t("关闭外部随手写"),()=>{this.scribbleProvider=undefined;this.cancelScribble();close();this.drawContext();},this.scribbleProvider?'':'✓');
      for(const id of ['android','iink'] as const){
        const route=scribbleRoute(this.app,this.contentEl.win,id);
        if(!route)continue;
        row(group,route.label,()=>{this.cancelScribble();this.scribbleProvider=id;close();this.drawContext();},this.scribbleProvider===id?'✓':'');
      }
      if(Platform.isAndroidApp)row(group,t("配置 Android 伴侣"),()=>{close();new AndroidInkSettingsDialog(this.app,{externalGestureConfigured:()=>useExternalScratch(loadIinkPrefs(this.app),iinkDevice(Platform))}).open();});
      row(group,t("配置 iink 服务"),()=>{close();new IinkSettingsDialog(this.app).open();});
      if(this.inlineEditor?.scribble&&this.scribbleProvider)row(group,t("在当前选区手写"),()=>{close();this.inlineEditor?.scribble?.();});
    });
  }
  private cancelScribble(){
    const stop=this.cancelScribbleCapture;this.cancelScribbleCapture=undefined;stop?.();
    this.scribbleRequest?.abort();this.scribbleRequest=undefined;this.scribblePanel?.close();this.scribblePanel=undefined;
  }
  private currentScribbleRoute(route:ScribbleRoute){
    return this.scribbleProvider===route.id&&scribbleRoute(this.app,this.contentEl.win,route.id)?.key===route.key;
  }
  private scribbleViewCurrent(s:Surface,route:ScribbleRoute,book:Notebook,revision:number){
    return this.valid&&!this.closed&&!this.reading&&this.tool==='text'&&this.book===book&&this.page===s.page&&
      !s.page.locked&&s.epoch===this.renderEpoch&&s.sheet.isConnected&&!this.contentEl.doc.hidden&&
      this.selectionImageRevision===revision&&this.currentScribbleRoute(route)&&
      (typeof this.app.workspace.getActiveViewOfType!=='function'||this.app.workspace.getActiveViewOfType(PenbookView)===this);
  }
  private openScribblePad(route:ScribbleRoute,anchor:()=>{x:number;y:number}|undefined,target:ScribbleInsertion,seed?:LiveInkStroke,review?:{label:string;go:()=>void}){
    if(!target.valid())return;
    this.scribblePanel?.close();let panel:ScribblePanel|undefined;
    panel=new ScribblePanel(this.contentEl.doc,{anchor,target,seed,review,label:route.label,closed:()=>{if(this.scribblePanel===panel)this.scribblePanel=undefined;},
      run:(strokes,signal)=>{
        if(!target.valid())return Promise.reject(Error(t("文字位置已变化。")));
        return route.text(strokes,signal);
      }});
    if(panel.root.isConnected)this.scribblePanel=panel;
  }
  private scribblePlacement(s:Surface,screen:LiveInkPoint|undefined,route:ScribbleRoute,valid:()=>boolean,hit?:ScribbleTextHit,at?:number,seed?:LiveInkStroke,review?:{label:string;go:()=>void}){
    const box=s.sheet.getBoundingClientRect();
    const point=screen?scribbleFromScreen(screen,box,s.page):undefined;
    const o=hit?.item,old=o?.text??'',caret=at===undefined?undefined:hit?.target.carets.find(c=>c.pos===at);
    if(!point&&!caret)return;
    const x=point?.[0]??0,y=point?.[1]??0;
    const current=()=>valid()&&(!o||s.page.items.includes(o)&&editableScratchText(o)&&o.text===old&&!coveredByTape(o,s.page.items));
    const anchor=()=>{
      if(!current())return;
      const now=s.sheet.getBoundingClientRect();
      return caret&&o?scribbleToScreen(caret.x,caret.y,now,s.page,o):scribbleToScreen(x,y,now,s.page);
    };
    this.openScribblePad(route,anchor,{valid:current,apply:value=>{
      if(!current()||!value.trim())return false;
      if(o&&caret){this.applyScribbleText(s.page,o,old.slice(0,caret.pos)+value+old.slice(caret.pos));return true;}
      const w=Math.max(1,Math.min(320,s.page.width-16)),font=this.textStyle.fontSize,leading=this.textStyle.lineHeight;
      const ctx=ownerElement(this.contentEl.doc,'canvas').getContext('2d');if(ctx)ctx.font=font+'px '+this.textStyle.font;
      const lines=wrapTextRows(value,Math.max(1,w-16),text=>ctx?.measureText(text).width??text.length*font).length;
      const h=Math.max(60,lines*font*leading+20);
      if(h>s.page.height)return false;
      const before=this.snapshot(),{pinned,...style}=this.textStyle;
      const fresh={...item('text',Math.max(0,Math.min(x,s.page.width-w)),Math.max(0,Math.min(y,s.page.height-h)),w,h,this.color),...style,text:value};
      s.page.items.push(fresh);this.selection=new Set([fresh.id]);this.changed(before);this.repaint();this.drawSidebar();return true;
    }},seed,review);
  }
  private applyScribbleText(page:Page,o:Item,value:string){
    if(page!==this.page||page.locked||!page.items.includes(o)||!editableScratchText(o)||value===o.text)return;
    const ctx=ownerElement(this.contentEl.doc,'canvas').getContext('2d'),size=o.fontSize??22;
    if(ctx)ctx.font=`${o.italic?'italic ':''}${o.bold?'bold ':''}${size}px ${o.font??'sans-serif'}`;
    const lines=wrapTextRows(value,Math.max(1,o.bw-16),text=>ctx?.measureText(text).width??text.length*size).length;
    const nextHeight=Math.max(o.bh,lines*size*(o.lineHeight??1.4)+16);
    const before=this.snapshot();o.text=value;o.h=o.h*nextHeight/o.bh;o.bh=nextHeight;this.changed(before);this.repaint();this.drawSidebar();
  }
  private beginScribble(e:PointerEvent,s:Surface,route:ScribbleRoute){
    if(this.gesture||s.page.locked||!s.visible||!s.backgroundReady)return false;
    e.preventDefault();this.cancelScribble();this.inlineEditor?.finish(true,true);
    this.activate(s);
    if(this.page!==s.page)return false;
    const book=this.book,revision=this.selectionImageRevision,doc=this.contentEl.doc;
    const valid=()=>this.scribbleViewCurrent(s,route,book,revision);
    const trace=createSvg('svg');trace.classList.add('pb-scribble-live');trace.setAttribute('aria-hidden','true');
    const line=trace.createSvg('polyline');doc.body.appendChild(trace);
    const settle=()=>{this.cancelScribbleCapture=undefined;trace.remove();};
    this.cancelScribbleCapture=captureScribblePen(e,s.ui,ps=>{
      line.setAttribute('points',ps.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' '));
    },(kind,ps)=>{
      settle();if(!valid()||!ps.length)return;
      const start=ps[0],box=s.sheet.getBoundingClientRect();
      const pt=scribbleFromScreen(start,box,s.page);
      if(kind==='tap'){const o=[...s.page.items].reverse().find(o=>['text','sticky','link'].includes(o.kind)&&contains(o,pt[0],pt[1]));void this.run(()=>o?this.editItem(o,[pt[0],pt[1],.5]):this.insertObject('text',[pt[0],pt[1],.5]));return;}
      const targets=()=>localScribbleTargets(doc,s.page,box,ps,o=>s.vectorInk.el.classList.contains('pb-vector-hidden')?undefined:s.vectorInk.textSource(o));
      if(kind==='hold'){
        const hits=targets(),one=hits.length===1?hits[0]:undefined,caret=one?nearestScribbleCaret(one):undefined;
        if(one&&!caret&&contains(one.item,pt[0],pt[1])){void this.run(()=>this.editItem(one.item));return;}
        this.scribblePlacement(s,start,route,valid,caret?one:undefined,caret?.pos);
        return;
      }
      const request=new AbortController();this.scribbleRequest=request;
      const still=()=>valid()&&!request.signal.aborted;
      const source=targets();
      void(async()=>{
        let label:string|undefined;
        try{
          if(source.length&&route.gesture)label=await route.gesture(ps,request.signal);
        }catch { /* Preserve the ink for retry; never retry at another service. */ }
        if(!still())return;
        const now=s.sheet.getBoundingClientRect();
        const stable=Math.abs(now.left-box.left)<1&&Math.abs(now.top-box.top)<1&&Math.abs(now.width-box.width)<1&&Math.abs(now.height-box.height)<1;
        if(!stable)return;
        const result=label?scribblePlan(label==='top-bottom'?'verticalbar':label,source):undefined;
        if(result){
          const {item:o,plan}=result,hit=source.find(x=>x.item===o),old=o.text??'';
          if(!hit)return;
          if(plan.kind==='select'){await this.run(()=>this.editItem(o,undefined,[plan.from,plan.to]));return;}
          if(plan.kind==='open'){this.scribblePlacement(s,start,route,valid,hit,plan.pos);return;}
          if(plan.kind==='delete'){
            let next=old;
            for(const range of [...plan.ranges].sort((a,b)=>b.from-a.from))next=next.slice(0,range.from)+next.slice(range.to);
            this.applyScribbleText(s.page,o,next);return;
          }
          const next=plan.kind==='newline'?old.slice(0,plan.pos)+'\n'+old.slice(plan.pos):
            plan.removeTo!==undefined?old.slice(0,plan.pos)+old.slice(plan.removeTo):old.slice(0,plan.pos)+' '+old.slice(plan.pos);
          this.scribblePlacement(s,start,route,valid,hit,plan.pos,ps,{label:plan.kind==='newline'?t("确认换行"):plan.removeTo!==undefined?t("确认合并空格"):t("确认插入空格"),go:()=>{if(valid()&&o.text===old)this.applyScribbleText(s.page,o,next);}});
          return;
        }
        // If there is an unambiguous nearby insertion point, writing may be
        // previewed there; ambiguous or covered text is never automatically edited.
        const close=source.length===1?nearestScribbleCaret(source[0]):undefined;
        this.scribblePlacement(s,start,route,valid,close?source[0]:undefined,close?.pos,ps);
      })().finally(()=>{if(this.scribbleRequest===request)this.scribbleRequest=undefined;});
    },settle);
    return true;
  }
  private handTape?:{pointer:number;surface:Surface;tape:Item;x:number;y:number;left:number;top:number;started:number;dragged:boolean;cancelled:boolean};
  private handTapeWithinSlop(e:PointerEvent):boolean{
    const tap=this.handTape;
    if(!tap||tap.pointer!==e.pointerId||tap.cancelled||tap.dragged)return false;
    const outside=(p:PointerEvent)=>Math.hypot(p.clientX-tap.x,p.clientY-tap.y)>=5;
    if(outside(e)||e.getCoalescedEvents?.().some(outside)||this.stage.scrollLeft!==tap.left||this.stage.scrollTop!==tap.top)tap.dragged=true;
    return !tap.dragged;
  }
  private releaseHandTape(e:PointerEvent){
    const tap=this.handTape;if(!tap||tap.pointer!==e.pointerId)return;
    const active=this.handTapeWithinSlop(e);this.handTape=undefined;
    if(!active||e.timeStamp-tap.started>500||this.reading||this.tool!=='hand'||!e.isPrimary||e.button!==0||!this.valid||!tap.surface.ui.isConnected||this.page!==tap.surface.page||tap.surface.page.locked)return;
    const [x,y]=this.point(e,tap.surface);
    if(this.tapeAt(tap.surface,x,y)!==tap.tape)return;
    const before=this.snapshot();tap.tape.revealed=!tap.tape.revealed;this.changed(before);this.repaint();
  }
  private tapeAt(s:Surface,x:number,y:number){for(let i=s.page.items.length-1;i>=0;i--){const o=s.page.items[i];if(o.kind==='tape'&&contains(o,x,y))return o;}}
  private pointerDown(e:PointerEvent,s:Surface,input?:ZoomInput){
    if(this.handTape)this.handTape.cancelled=true;
    if(input)this.readingInput();
    if(!this.valid||e.pointerType==='pen'&&!this.plugin.settings.penEnabled)return;
    if(this.zoomDrag?.source==='wheel'||e.pointerType!=='touch'&&this.zoomDrag)this.finishViewportZoom();
    this.externalScratch?.cancel();
    rememberAnchor(null);
    if(e.pointerType==='pen'){this.lastPen=Date.now();this.touches.clear();this.pinch=undefined;}
    if(e.pointerType==='touch'&&(Date.now()-this.lastPen<700||this.gesture?.pointer!==undefined&&this.gesture.tool!=='hand'))return;
    let tool=this.reading?'hand':this.tool;
    if(e.pointerType==='pen'&&(e.button===5||(e.buttons&32)!==0||e.button===2))tool='eraser';
    const quickTouch=e.pointerType==='touch'&&tool==='shape'&&this.quickMode&&!s.page.locked&&Boolean((()=>{const [x,y]=this.point(e,s);return this.diagramTargetAt(s.page,x,y);})());
    const connectorTouch=e.pointerType==='touch'&&tool==='shape'&&this.connectorMode&&!s.page.locked&&Boolean(this.connectorStart?.page===s.page||
      (()=>{const [x,y]=this.point(e,s);return snapConnector(s.page.items,[x,y],14/this.zoom);})());
    const panning=!input&&e.pointerType==='touch'&&!quickTouch&&!connectorTouch&&(!this.fingerInk||this.reading||tool==='hand');
    const textPlacement=!panning&&(tool==='sticky'||tool==='text');
    if(tool==='text'&&!input&&!this.reading&&this.scribbleProvider&&isScribblePen(e)){
      const route=scribbleRoute(this.app,this.contentEl.win,this.scribbleProvider);
      if(route&&this.beginScribble(e,s,route))return;
    }
    if(this.inlineEditor){
      this.inlineEditor.finish(true,true);
      if(textPlacement){this.inlineClosedByPointer=performance.now();return;}
    }
    if(!textPlacement)e.preventDefault();(input?.capture??s.ui).setPointerCapture(e.pointerId);this.activate(s);if(!textPlacement)(input?.capture??this.root).focus({preventScroll:true});
    if(!input&&!this.reading&&tool==='hand'&&e.isPrimary&&e.button===0&&!this.sampleColor&&!s.page.locked&&!this.gesture&&!this.touches.size){
      const [x,y]=this.point(e,s),tape=this.tapeAt(s,x,y);
      if(tape)this.handTape={pointer:e.pointerId,surface:s,tape,x:e.clientX,y:e.clientY,left:this.stage.scrollLeft,top:this.stage.scrollTop,started:e.timeStamp,dragged:false,cancelled:false};
    }
    if(panning){this.touches.set(e.pointerId,{x:e.clientX,y:e.clientY});if(this.touches.size===2&&!this.pageZoomLocked){const[a,b]=[...this.touches.values()];const anchor=this.anchorAt(midpoint(a,b));if(anchor)this.pinch={distance:distance(a,b),zoom:this.zoom,anchor};}return;}
    if(this.gesture)return;let pt=this.point(e,s,input?.rect);
    const contour=tool==='lasso'?this.currentContour():undefined;
    if(contour){
      const points=contourWorldNodes(contour);let nearest=-1,distance=14/this.zoom;
      points.forEach(([x,y],i)=>{const d=Math.hypot(pt[0]-x,pt[1]-y);if(d<distance){nearest=i;distance=d;}});
      if(nearest<0){this.contourEdit=undefined;this.updateSelectionBar();this.repaint();return;}
      this.gesture={pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,before:this.snapshot(),refreshWires:watchConnectorGeometry(s.page.items,new Set([contour.id])),contour:{o:contour,origin:clone(contour),node:nearest}};
      return;
    }
    if(tool==='shape'&&this.quickMode&&!input){
      if(e.button!==0||s.page.locked)return;
      const o=this.diagramTargetAt(s.page,pt[0],pt[1]);this.quickTarget=o?{page:s.page,id:o.id}:undefined;
      this.renderQuickDiagram(s);return;
    }
    if(tool==='shape'&&this.connectorMode&&!input){
      if(e.button!==0||s.page.locked)return;
      const start=this.connectorStart?.page===s.page?this.connectorStart.end:undefined;
      if(start){this.gesture={pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,connectorDraw:{end:start,tap:true}};return;}
      const hit=snapConnector(s.page.items,[pt[0],pt[1]],14/this.zoom);
      if(hit)this.gesture={pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,connectorDraw:{end:hit.end,tap:false}};
      return;
    }
    const selected=tool==='lasso'?this.selectedConnector():undefined;
    if(selected?.connector&&e.button===0&&!s.page.locked&&!selected.locked){
      const bend=this.bendEdit;
      if(bend?.id===selected.id){
        const layout=this.currentConnectorLayout(selected);
        if(layout){
          const endpoints=[{which:'from',point:layout.points[0]},{which:'to',point:layout.points.at(-1)!}] as const;
          const end=endpoints.find(({point:[x,y]})=>Math.hypot(x-pt[0],y-pt[1])<=8/this.zoom);
          if(end){
            this.gesture={pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,connectorAnchor:{item:selected,which:end.which}};
            return;
          }
          const index=connectorBendAt(selected,layout,[pt[0],pt[1]],13/this.zoom);
          if(index!==undefined){
            bend.index=index;
            this.gesture={pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,before:this.snapshot(),refreshWires:watchConnectorGeometry(s.page.items,new Set([selected.id])),
              connectorBend:{item:selected,offset:selected.connector.offset,index,bends:selected.connector.bends?.slice()}};
            this.updateSelectionBar();this.paintUI(s);return;
          }
          if(this.addConnectorBend(selected,[pt[0],pt[1]],12/this.zoom))return;
        }
        // Outside the line exits only the explicit bend editor, then normal lasso can take over.
        this.bendEdit=undefined;this.updateSelectionBar();this.paintUI(s);
      }
      const route=selected.connector.bends?.length?undefined:connectorItemPath(selected),h=route&&foldedHandle(route);
      if(h&&Math.hypot(pt[0]-h[0],pt[1]-h[1])<=13/this.zoom){
        this.gesture={pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,before:this.snapshot(),refreshWires:watchConnectorGeometry(s.page.items,new Set([selected.id])),connectorBend:{item:selected,offset:selected.connector.offset}};
        return;
      }
    }
    const frame=tool==='lasso'&&!selected?this.selectionFrame():null,selectionHit=frame?this.selectionHit(pt,frame):undefined;
    const tape=this.reading&&!s.page.locked?this.tapeAt(s,pt[0],pt[1]):undefined;if(tape){const before=this.snapshot();tape.revealed=!tape.revealed;this.changed(before);this.repaint();return;}
    if(s.page.locked&&!['hand','laser'].includes(tool)){new Notice(t("页面已锁定，请在更多中解锁"));return;}
    if(this.reading){const o=[...s.page.items].reverse().find(o=>o.kind==='link'&&contains(o,pt[0],pt[1]));if(o){void this.run(()=>this.openLink(o.target??''));return;}}
    if(textPlacement){
      const existing=[...s.page.items].reverse().find(o=>(o.kind==='text'||o.kind==='sticky'||o.kind==='link')&&contains(o,pt[0],pt[1]));
      if(existing){void this.run(()=>this.editItem(existing,pt));return;}
      if(tool==='text'){void this.run(()=>this.insertObject('text',pt));return;}
    }
    if(tool==='link'){void this.run(()=>this.insertObject('link',pt));return;}
    if(tool==='lasso'&&this.lassoMode==='polygon'&&(this.polygon||!selectionHit)){this.polygonPoint(s,pt);return;}
    const guide=this.rulerSnap&&(tool==='pen'||tool==='shape'&&!this.quickMode&&!this.connectorMode&&!this.automaticShape&&this.shape==='line')?this.activeRuler(s):undefined;
    // Use the maximum nominal pressure-sensitive radius, leaving a small visual gap.
    const radius=this.width*(tool==='pen'&&this.pen!=='ballpoint'&&this.pen!=='highlighter'?1:.5)+.8;
    const ruler=guide?latchRuler(pt,guide,input?.zoom??this.zoom,radius):undefined;
    if(ruler){
      pt=projectRulerStroke(pt,ruler);
      if(tool==='pen'&&this.pen==='pencil'){
        ruler.pencil={width:this.width,color:this.color,ink:this.snapshotTip(this.ink)};
        pt[2]=.5;
      }
    }
    const before=['hand','laser','sticky','table'].includes(tool)||tool==='lasso'&&!selectionHit?undefined:this.snapshot();
    const scratch=(this.plugin.settings.scratchErase===true||this.plugin.settings.scratchText===true)&&e.pointerType==='pen'&&tool==='pen'&&!ruler
      &&this.pen!=='highlighter'&&this.ink.nib!=='flat'&&!this.ink.straight&&(this.ink.style??'solid')==='solid'
      ?{book:this.book,started:e.timeStamp,zoom:input?.zoom??this.zoom,before:scratchBaseline(s.page.items),text:this.plugin.settings.scratchText===true?scratchTextBaseline(s.page.items):undefined,route:this.scratchRoute()}
      :undefined;
    const lassoPath=tool==='lasso'&&!selectionHit?(this.lassoMode==='rectangle'?'rectangle':'free'):undefined;
    const inkContact=tool==='pen'&&!ruler&&hasRoundPenContact(this.pen)?{x:e.clientX,y:e.clientY,stationary:true}:undefined;
    this.gesture={scratch,lassoPath,ruler,inkContact,zoomInput:input,pointer:e.pointerId,surface:s,tool,points:[pt],start:pt,last:pt,lastMoved:performance.now(),before,eraseSession:tool==='eraser'?uid():undefined,erasedStrokes:tool==='eraser'?new Set():undefined,eraseOutlines:tool==='eraser'?new Map():undefined};
    if(tool==='lasso'){
      if(frame&&selectionHit){this.gesture.mode=selectionHit;this.gesture.frame=frame;if(selectionHit==='resize')this.gesture.resizeHandle=resizeHandleAt(frame,[pt[0],pt[1]],false,14/this.zoom);const moving=movableUnits(this.page.items,this.selection).flatMap(u=>u.items).filter(o=>!validConnector(o.connector));
        this.gesture.original=clone(moving);
        this.gesture.refreshWires=watchConnectorGeometry(s.page.items,new Set(moving.map(o=>o.id)));
        if(selectionHit==='move'&&moving.length&&this.layout!=='single'&&!input&&e.pointerType!=='touch'&&e.button===0){
          const ids=new Set(this.selection),transferable=transferableSelection(this.book,s.page,ids);
          const pages=[this.book.pages[this.index-1],this.book.pages[this.index+1]];
          const peers=pages.flatMap(p=>{const shell=this.shellMap.get(p);return shell?[shell.attach()]:this.surfaces.filter(other=>other.page===p);});
          this.gesture.pageDrag={book:this.book,ids,revision:this.selectionImageRevision,moving,peers,transferable,
            bounds:transferable.length&&peers.length?transferableBounds(transferable):undefined};
        }
        if(selectionHit==='move'&&moving.length&&(this.snapGrid||this.snapObjects)){
          const pinned=new Set(moving.map(o=>o.id));
          this.gesture.snap={source:movingEdges(moving),targets:this.snapObjects?targetEdges(this.page.items.filter(o=>!pinned.has(o.id))):{x:[],y:[]},grid:this.snapGrid?this.page.spacing:0};
        }}
      else this.paintUI(s);
    }
    if(ruler){const started=this.gesture;this.queuePreview(()=>{if(this.gesture===started)this.paintRulerLength(s);});}
    if(tool==='pen')this.drawPendingPen(this.gesture);
    if(tool==='tape'){this.gesture.tapePreview=this.tapeStamp(pt[0],pt[1]);this.paintUI(s);}
    if(tool==='eraser'){this.queueErase(this.gesture,pt,pt);this.paintUI(s,undefined,undefined,pt);}
    if(tool==='laser')this.laserPoint(s,pt,true);
  }
  private pageDropHit(g:Gesture,x:number,y:number){
    const drag=g.pageDrag;
    if(!drag||!this.valid||this.reading||this.closed||this.tool!=='lasso'||this.layout==='single'||this.book!==drag.book||
      this.page!==g.surface.page||g.surface.page.locked||this.selectionImageRevision!==drag.revision||
      this.selection.size!==drag.ids.size||Array.from(drag.ids).some(id=>!this.selection.has(id)))return;
    const stage=this.stage.getBoundingClientRect();
    // The active selection Canvas is reparented above the stage. Skip only
    // that capture overlay; other UI at the pointer remains a drop blocker.
    const element=this.contentEl.doc.elementsFromPoint(x,y).find(node=>node!==g.surface.ui);
    const sheet=element?.closest('.pb-sheet');if(!sheet)return;
    const surface=sheet===g.surface.sheet?g.surface:drag.peers.find(peer=>peer.sheet===sheet);
    if(!surface?.visible||!surface.backgroundReady||surface.page.locked||surface.epoch!==this.renderEpoch)return;
    const point=pointInSheet(stage,surface.sheet.getBoundingClientRect(),x,y,surface.page);
    if(point)return {surface,point};
  }
  private setPageDrop(drag:PageDrag,target?:Surface){
    if(drag.target===target)return;
    drag.target?.sheet.removeClass('pb-page-drop-target');
    drag.target=target;
    target?.sheet.addClass('pb-page-drop-target');
  }
  private resetPageDragPreview(g:Gesture){
    const drag=g.pageDrag,positions=drag?.preview,original=g.original;
    if(!drag||!positions||!original)return false;
    drag.preview=undefined;
    if(!drag.book.pages.includes(g.surface.page)||this.book!==drag.book||unloaded(g.surface.page))return false;
    const current=new Set(g.surface.page.items);
    let changed=false;
    for(const [i,item] of drag.moving.entries()){
      const old=original[i],latest=positions[i];
      if(!current.has(item)||item.x!==latest[0]||item.y!==latest[1])continue;
      if(item.x!==old.x||item.y!==old.y){item.x=old.x;item.y=old.y;changed=true;}
    }
    return changed;
  }
  private refreshPageDrop(){
    const g=this.gesture;
    if(g?.pageDrag?.last)this.previewPageDrop(g,...g.pageDrag.last);
  }
  private previewPageDrop(g:Gesture,x:number,y:number){
    const drag=g.pageDrag;if(!drag)return false;
    drag.last=[x,y];
    const hit=this.pageDropHit(g,x,y);
    if(hit?.surface===g.surface){
      this.setPageDrop(drag);
      const current=new Set(g.surface.page.items);
      if(drag.moving.every(item=>current.has(item)&&!item.locked))return true;
      if(this.resetPageDragPreview(g))this.repaint();
      return false;
    }
    if(this.resetPageDragPreview(g))this.repaint();
    const grab={x:g.start[0],y:g.start[1]};
    const target=hit?.surface;
    if(target&&drag.target===target)return false;
    const possible=hit&&target&&drag.bounds&&planAdjacentDrop(drag.book,g.surface.page,target.page,drag.ids,drag.transferable,grab,hit.point,drag.bounds);
    this.setPageDrop(drag,possible?target:undefined);
    return false;
  }
  private finishPageDrop(g:Gesture,commit:boolean){
    const drag=g.pageDrag;
    if(!drag)return false;
    this.setPageDrop(drag);
    const hit=commit&&drag.release?this.pageDropHit(g,...drag.release):undefined;
    if(hit?.surface===g.surface&&g.original){
      const x=hit.point.x-g.start[0],y=hit.point.y-g.start[1],snap=g.snap;
      const dx=snap?snapOffset(x,'x',snap.source,snap.targets.x,snap.grid,8/this.zoom):x,
        dy=snap?snapOffset(y,'y',snap.source,snap.targets.y,snap.grid,8/this.zoom):y;
      const current=new Set(g.surface.page.items);
      if(drag.moving.every((item,i)=>current.has(item)&&!item.locked&&
        item.x===(drag.preview?.[i][0]??g.original![i].x)&&item.y===(drag.preview?.[i][1]??g.original![i].y))){
        drag.moving.forEach((item,i)=>{item.x=g.original![i].x+dx;item.y=g.original![i].y+dy;});
        return false; // ordinary in-page move and existing undo
      }
    }
    const reset=this.resetPageDragPreview(g);
    const source=g.surface.page;
    const plan=hit&&hit.surface!==g.surface&&drag.bounds?planAdjacentDrop(drag.book,source,hit.surface.page,drag.ids,drag.transferable,
      {x:g.start[0],y:g.start[1]},hit.point,drag.bounds):undefined;
    if(hit&&plan){
      const before=this.snapshot(),target=hit.surface;
      source.items=plan.sourceItems;target.page.items=plan.targetItems;
      const ownIds=new Map(plan.moved.map(o=>[o.id,o.id]));
      for(const o of plan.moved)if(o.connector){o.connector=clone(o.connector);remapConnector(o,ownIds);}
      refreshPageConnectors(source.items,true);
      this.activate(target);
      this.selection=new Set(plan.moved.map(o=>o.id));this.changed(before);this.drawSidebar();
      void this.run(()=>this.paint(g.surface));this.repaint();
    }else if(reset){refreshPageConnectors(source.items);if(this.page===source)this.repaint();else void this.run(()=>this.paint(g.surface));}
    else if(g.surface.sheet.isConnected)this.paintUI(g.surface);
    return true; // outside, invalid, or cross-page transaction: do not also commit a local move
  }
  private pointerMove(e:PointerEvent,s:Surface){
    if(e.pointerType==='pen')this.lastPen=Date.now();
    const active=this.gesture,penDrawing=active?.tool==='pen'&&active.pointer===e.pointerId&&!active.ending;
    if(e.pointerType!=='touch'&&!penDrawing){
      const hover=this.point(e,s);this.hover={surface:s,point:hover};
      let cursor='';
      if(this.tool==='lasso'){
        const contour=this.currentContour(),f=s.page===this.page?this.selectionFrame():null;
        if(contour){
          const [x,y]=hover;cursor=contourWorldNodes(contour).some(p=>Math.hypot(p[0]-x,p[1]-y)<14/this.zoom)?'grab':'default';
        }else{
          const drag=active?.pointer===e.pointerId?active:undefined;
          const hit=f?this.selectionHit(hover,f):undefined;
          const handle=drag?.resizeHandle??(hit==='resize'&&f?resizeHandleAt(f,[hover[0],hover[1]],false,14/this.zoom):undefined);
          const frame=drag?.frame??f;
          cursor=handle&&frame?selectedResizeCursor(frame,handle):drag?.mode==='rotate'?'grabbing':hit==='rotate'?'grab':drag?.mode==='move'||hit==='move'?'move':'default';
        }
      }
      if(s.ui.style.cursor!==cursor)s.ui.setCssProps({cursor});
      if(!this.gesture&&!['pen','eraser','tape'].includes(this.tool))this.queuePreview(()=>{if(!this.gesture&&this.hover?.surface===s)this.paintUI(s,undefined,undefined,this.hover.point);});
    }
    if(this.handTapeWithinSlop(e))return;
    if(this.touches.has(e.pointerId)){
      e.preventDefault();const old=this.touches.get(e.pointerId)!;this.touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(this.touches.size===1||this.pageZoomLocked){const [x,y]=lockedTouchPan(this.touches.size,e.clientX-old.x,e.clientY-old.y);this.stage.scrollLeft-=x;this.stage.scrollTop-=y;}
      else if(this.pinch&&this.touches.size===2){
        const [a,b]=this.touches.values(),pinch=this.pinch;
        this.previewViewportZoom(limitZoom(pinch.zoom*distance(a,b)/Math.max(1,pinch.distance)),pinch.anchor,'pinch');
        pinch.anchor.target=midpoint(a,b);
      }
      return;
    }
    const g=this.gesture;if(!g||g.ending||g.pointer!==e.pointerId)return;e.preventDefault();const r=g.zoomInput?.rect??g.surface.sheet.getBoundingClientRect();
    if(g.holdShape){
      const pt=this.point(e,g.surface,r);
      if(!g.zoomInput&&e.pointerType!=='touch')this.hover={surface:g.surface,point:pt};
      this.adjustHeldShape(g,pt);this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface);});return;
    }
    const ruler=g.ruler;
    const mapPoint=ruler?(p:Point)=>projectRulerStroke(ruler.pencil?[p[0],p[1],.5]:p,ruler):undefined;
    const packet=g.tool==='pen'?appendInkPacket(e,g.points,r,g.surface.page.width,g.surface.page.height,this.plugin.settings.pressure,mapPoint,this.pen==='pencil'&&!g.ruler,g.inkContact):undefined;
    const raw=packet?.latest??this.point(e,g.surface,r),pt=!packet&&mapPoint?mapPoint(raw):raw,last=g.last;

    if(g.connectorDraw){g.last=pt;this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface,undefined,undefined,pt);});return;}
    if(g.connectorAnchor){
      const moving=g.connectorAnchor,data=moving.item.connector;
      if(!validConnector(data)||moving.item.locked||g.surface.page.locked||g.surface.page!==this.page)return;
      const exclude=data[moving.which==='from'?'to':'from'].itemId;
      moving.hit=snapConnector(g.surface.page.items,[pt[0],pt[1]],14/this.zoom,exclude)?.point;
      g.last=pt;this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface);});return;
    }
    if(g.connectorBend){
      const {item,offset,index,bends}=g.connectorBend,data=item.connector;
      if(!data||item.locked||g.surface.page.locked||g.surface.page!==this.page)return;
      if(index!==undefined&&bends){
        const limit=Math.max(this.page.width,this.page.height)*2,delta:[number,number]=[pt[0]-g.start[0],pt[1]-g.start[1]];
        const next=changedBend(data,index,delta,bends[index]);
        if(!next||Math.max(Math.abs(next[index][0]),Math.abs(next[index][1]))>limit)return;
        data.bends=next;g.edited=Math.hypot(...delta)>1e-7;g.refreshWires?.();this.repaint();return;
      }
      const i=data.axis==='x'?0:1;
      const limit=Math.max(this.page.width,this.page.height)*2;data.offset=Math.max(-limit,Math.min(limit,offset+pt[i]-g.start[i]));g.edited=Math.abs(data.offset-offset)>1e-7;
      g.refreshWires?.();this.repaint();return;
    }
    if(g.tool==='hand'){this.stage.scrollLeft-=(pt[0]-last[0])*this.zoom;this.stage.scrollTop-=(pt[1]-last[1])*this.zoom;g.last=this.point(e,g.surface);return;}
    if(g.contour){
      const {o,origin,node}=g.contour;if(g.surface.page===this.page&&!this.page.locked&&!o.locked&&this.page.items.includes(o)){
        const edited=moveContourNode(origin,node,pt[0]-g.start[0],pt[1]-g.start[1]);
        Object.assign(o,edited);
        if(edited===origin){o.smoothContour=origin.smoothContour;o.ellipseAxes=origin.ellipseAxes;o.shapeMirror=origin.shapeMirror;o.points=origin.points;}
        g.edited=edited!==origin;g.last=pt;g.refreshWires?.();this.repaint();
      }return;
    }
    if(g.pageDrag&&!this.previewPageDrop(g,e.clientX,e.clientY))return;
    if(g.mode&&g.original&&g.frame){const rawX=pt[0]-g.start[0],rawY=pt[1]-g.start[1],snap=g.snap,dx=snap?snapOffset(rawX,'x',snap.source,snap.targets.x,snap.grid,8/this.zoom):rawX,dy=snap?snapOffset(rawY,'y',snap.source,snap.targets.y,snap.grid,8/this.zoom):rawY,f=g.frame;
      const only=g.original.length===1?g.original[0]:undefined,handle=g.resizeHandle;
      const keepRatio=!!handle?.x&&!!handle.y&&only?.kind==='shape'&&(only.shape==='ellipse'&&!axisResizable(only)||only.shape==='triangle');
      const resized=handle?selectedResizeFrame(f,handle,[g.start[0],g.start[1]],[pt[0],pt[1]],keepRatio):undefined,a=Math.atan2(pt[1]-f.cy,pt[0]-f.cx)-Math.atan2(g.start[1]-f.cy,g.start[0]-f.cx);
      if(g.mode==='rotate')this.selectionAngle=f.angle+a;
      for(const original of g.original){const o=this.page.items.find(o=>o.id===original.id)!;if(g.mode==='move'){o.x=original.x+dx;o.y=original.y+dy;}else if(g.mode==='rotate'){const x=original.x+original.w/2-f.cx,y=original.y+original.h/2-f.cy;o.x=f.cx+x*Math.cos(a)-y*Math.sin(a)-original.w/2;o.y=f.cy+x*Math.sin(a)+y*Math.cos(a)-original.h/2;o.rotation=original.rotation+a*180/Math.PI;}else if(resized)Object.assign(o,resizeSelectionItem(original,f,resized));}
      g.refreshWires?.();
      if(g.pageDrag)g.pageDrag.preview=g.pageDrag.moving.map(o=>[o.x,o.y]);
      g.last=pt;this.repaint();return;
    }
    if(g.tool==='laser'){this.laserPoint(g.surface,pt);}
    else if(g.tool==='pen'){
      if(e.pointerType!=='touch')this.hover={surface:g.surface,point:pt};
      const metrics=this.inkMetrics;if(metrics&&packet)metrics.packet(packet.count);
      if(Math.hypot(pt[0]-last[0],pt[1]-last[1])>1)g.lastMoved=performance.now();this.scheduleShape(g,pt,e.timeStamp);
      this.queuePreview(()=>{if(this.gesture!==g)return;
        const started=metrics?performance.now():0;this.drawPendingPen(g);
        if(metrics&&metrics===this.inkMetrics&&packet){const now=performance.now();metrics.submitted(packet.latestTime,started,now);
          if(this.metricsEl&&now-this.lastMetricsUpdate>500){this.lastMetricsUpdate=now;this.metricsEl.setText(metrics.summary());}}
      });
    }else if(g.tool==='shape'){if(Math.hypot(pt[0]-last[0],pt[1]-last[1])>1)g.lastMoved=performance.now();g.last=pt;if(this.automaticShape){if(Math.hypot(pt[0]-g.points.at(-1)![0],pt[1]-g.points.at(-1)![1])>.2)g.points.push(pt);this.scheduleShape(g,pt,e.timeStamp);}this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface,this.automaticShape?g.snapped??this.inkStroke(g.points,g.ruler):this.ruledShape(g));});}
    else if(g.tool==='tape'){g.points.push(pt);g.last=pt;this.queuePreview(()=>{if(this.gesture===g){g.tapePreview=this.tapeForGesture(g);this.paintUI(g.surface);}});}
    else if(g.tool==='table'){g.last=pt;this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface);});}
    else if(g.tool==='sticky'){g.last=pt;this.hover={surface:g.surface,point:pt};this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface);});}
    else if(g.tool==='lasso'){
      if(Math.hypot(pt[0]-g.start[0],pt[1]-g.start[1])*this.zoom>=3)g.lassoMoved=true;
      if(g.lassoPath==='rectangle')g.points=rectangularPath(g.start,pt,true);
      else g.points.push(pt);
      this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface,undefined,g.points);});
    }
    else if(g.tool==='eraser'){this.queueErase(g,last,pt);this.queuePreview(()=>{if(this.gesture===g)this.paintUI(g.surface,undefined,undefined,g.last);});}
    g.last=pt;
  }
  private pointerUp(e:PointerEvent){
    const tap=this.handTape;
    if(tap?.pointer===e.pointerId){if(!tap.cancelled&&!tap.dragged&&!this.handTapeWithinSlop(e))this.pointerMove(e,tap.surface);this.releaseHandTape(e);}
    if(this.touches.has(e.pointerId)){this.touches.delete(e.pointerId);if(this.touches.size<2){this.finishViewportZoom();this.pinch=undefined;}if(!this.touches.size)this.queuePageTracking();return;}
    if(this.gesture?.pointer===e.pointerId){const g=this.gesture;if(g.mode==='resize'||g.mode==='rotate'||g.contour||g.connectorBend)this.pointerMove(e,g.surface);const raw=this.point(e,g.surface,g.zoomInput?.rect),end=g.ruler?projectRulerStroke(raw,g.ruler):raw;if(g.ruler?.pencil)end[2]=.5;if(g.tool==='eraser'&&!g.ending)this.queueErase(g,g.last,end);g.last=end;
      if(g.tool==='table')g.tableReleased=true;
      if(g.tool==='tape')g.tapeReleased=true;
      if(g.pageDrag)g.pageDrag.release=[e.clientX,e.clientY];
      if(g.lassoPath){if(Math.hypot(end[0]-g.start[0],end[1]-g.start[1])*this.zoom>=3)g.lassoMoved=true;
        if(g.lassoPath==='rectangle')g.points=rectangularPath(g.start,end,true);
        else if(g.lassoMoved)g.points.push(end);}
      if(g.holdShape){
        if(!g.zoomInput)this.hover=e.pointerType==='touch'?undefined:{surface:g.surface,point:raw};
        g.snapped=g.heldShown;g.holdReleased=!!g.heldShown;
      }
      else if(g.tool==='pen'||g.tool==='shape'&&this.automaticShape){
        observeInkContact(g.inkContact,e);
        appendRelease(g.points,end,e.pressure);
        if(g.scratch&&e.pointerType==='pen')g.scratch.released=e.timeStamp;
      }
      void this.run(()=>this.finishGesture(true));
      return !!g.holdShape; // A held shape is not handwriting to advance the zoom box.
    }
  }
  private pointerCancel(e:PointerEvent){if(this.handTape?.pointer===e.pointerId)this.handTape=undefined;this.touches.delete(e.pointerId);this.finishViewportZoom();this.pinch=undefined;this.queuePageTracking();if(this.gesture?.pointer===e.pointerId)void this.run(()=>this.finishGesture(false));}
  private finishGesture(commit:boolean):void|Promise<void>{
    const current=this.gesture;
    if(current?.tool==='eraser'&&!current.finalized&&commit){return current.ending??(current.ending=this.finishEraser(current));}
    if(current?.tool==='eraser'&&!commit)this.backgroundEraser.stop();
    if(this.shapeTimer!==undefined)this.contentEl.win.clearTimeout(this.shapeTimer);this.shapeTimer=undefined;const g=this.gesture;if(!g)return;this.gesture=undefined;if(g.ruler)this.clearRulerLength();
    if(g.zoomInput&&(!g.holdShape||!g.holdReleased||!commit||g.surface.page.locked))this.writingZoom?.preview();
    if(g.tool==='table'){
      const frame=commit&&g.tableReleased?this.tableFrame(g):undefined;
      if(frame&&this.tool==='table'&&g.surface.page===this.page&&!this.page.locked)void this.run(()=>this.insertTable(g.surface,frame));
      else this.paintUI(g.surface);
      return;
    }
    if(g.connectorAnchor){
      const {item,which}=g.connectorAnchor,data=item.connector,page=g.surface.page;
      if(commit&&g.surface.page===this.page&&!page.locked&&!item.locked&&page.items.includes(item)&&validConnector(data)&&Math.hypot(g.last[0]-g.start[0],g.last[1]-g.start[1])>3/this.zoom){
        const exclude=data[which==='from'?'to':'from'].itemId,hit=snapConnector(page.items,[g.last[0],g.last[1]],14/this.zoom,exclude);
        if(hit){const before=this.snapshot();data[which]=hit.end;this.changed(before);this.repaint();return;}
      }
      this.paintUI(g.surface);return;
    }
    if(g.connectorDraw){
      if(commit&&g.surface.page===this.page&&!this.page.locked){
        const {end,tap}=g.connectorDraw;
        const other=snapConnector(this.page.items,[g.last[0],g.last[1]],14/this.zoom,end.itemId);
        const a=pointAtConnector(this.page.items.find(o=>o.id===end.itemId),end);
        if(a&&other&&(tap||Math.hypot(g.last[0]-g.start[0],g.last[1]-g.start[1])>3/this.zoom)){
          const b=other.point,before=this.snapshot(),axis=Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?'y':'x';
          const o:Item={...item('shape',a[0],a[1],1,1,this.color),shape:'polyline',width:this.width,strokeStyle:this.ink.style,connector:{from:end,to:other.end,axis,offset:0}};
          refreshConnector(o,new Map(this.page.items.map(o=>[o.id,o])));
          this.page.items.push(o);this.connectorStart=undefined;this.changed(before);this.setTool('lasso');this.selection=new Set([o.id]);this.updateSelectionBar();this.repaint();this.drawSidebar();return;
        }
        this.connectorStart=!tap&&a&&Math.hypot(g.last[0]-g.start[0],g.last[1]-g.start[1])<=3/this.zoom?{page:this.page,end}:undefined;
      }else this.connectorStart=undefined;
      this.paintUI(g.surface);return;
    }
    if(g.pageDrag&&this.finishPageDrop(g,commit))return;
    if(g.holdShape&&(!commit||!g.holdReleased||g.surface.page.locked)){if(g.zoomInput)this.writingZoom?.abortStrokeCapture(g.pointer);this.paintUI(g.surface);return;}
    // Paint the identical pose without its drag indicator while the persisted ink layer catches up.
    if(g.holdShape)this.paintUI(g.surface,g.snapped);
    if(g.tool==='laser'){if(this.laserTrail){if(commit){this.laserTrail.releasedAt=performance.now();this.animateLaser();}else this.laserTrail=undefined;}this.paintUI(g.surface);return;}
    if(!commit&&g.connectorBend){
      const {item,offset,bends}=g.connectorBend;if(item.connector){item.connector.offset=offset;item.connector.bends=bends;refreshPageConnectors(g.surface.page.items);}
      this.repaint();return;
    }
    if(!commit){if(!g.before||g.tool==='pen'||g.tool==='tape'){this.paintUI(g.surface);return;}Object.assign(this.book,clone(g.before));this.index=Math.min(this.index,this.book.pages.length-1);this.selection.clear();if(this.valid&&this.root)this.render();return;}
    let edited=false;
    let pending:{route:ScratchRoute;trace:ScratchTrace;ink:Item;action:ScratchAction}|undefined;
    if(g.tool==='pen'){
      const draft=g.scratch,origin=g.surface.page,release=draft?.released,route=draft?.route;
      const canDelete=draft&&release!==undefined&&(this.plugin.settings.scratchErase===true||this.plugin.settings.scratchText===true)&&draft.book===this.book&&origin===this.page&&!origin.locked
        &&!g.ruler&&this.pen!=='highlighter'&&this.ink.nib!=='flat'&&!this.ink.straight&&(this.ink.style??'solid')==='solid';
      // External decisions never run detectScratch, even for strokes with a single pass.
      const trace=canDelete&&!g.snapped&&(route?externalScratchTrace(g.points,draft.zoom):detectScratch(g.points,draft.zoom,release-draft.started));
      const ink=trace?this.inkStroke(g.points):g.snapped??this.inkStroke(this.penSamples(g),g.ruler);
      const action=trace&&this.scratchAction(g,trace,ink);
      if(action&&!route)this.applyScratchAction(origin,action);
      else{
        origin.items.push(ink); // visible and saved normally unless a safe positive arrives
        if(!g.holdShape)this.paintUI(g.surface,ink);
        if(action&&trace&&route?.classify)pending={route,trace,ink,action};
        else if(this.file&&!origin.locked&&this.readingInteractionEpoch===readingEpoch(this.app)&&readingPositionsEnabled(this.app)&&this.isReadingActive()){
          const presetId=this.activePenFavorite?.id;
          this.lastUsedReadingPen={epoch:readingEpoch(this.app),draft:{...this.captureInkDraft(),...(presetId?{presetId}:{})}};
          this.queueReadingSave();
        }
      }
      edited=true;
    }
    else if(g.tool==='tape'&&g.tapeReleased&&g.tapePreview&&!g.surface.page.locked){
      const placed=g.tapePreview;g.surface.page.items.push(placed);this.hover=undefined;
      this.paintUI(g.surface,placed);edited=true;
    }
    else if(g.tool==='sticky'){this.hover=undefined;this.paintUI(g.surface);void this.run(()=>this.insertObject('sticky',g.last));return;}
    else if(g.tool==='shape'&&g.points.length>1&&this.automaticShape){const fitted=g.snapped??this.autoShape(g)??this.fittedShape(g);if(fitted){g.surface.page.items.push(fitted);edited=true;}}
    else if(g.tool==='shape'&&!this.automaticShape&&Math.hypot(g.last[0]-g.start[0],g.last[1]-g.start[1])>2){g.surface.page.items.push(this.ruledShape(g));edited=true;}
    else if(g.contour||g.connectorBend){edited=Boolean(g.edited);}
    else if(g.mode){
      const original=new Map((g.original??[]).map(o=>[o.id,o]));
      edited=g.surface.page.items.some(o=>{const prev=original.get(o.id);return prev&&[o.x-prev.x,o.y-prev.y,o.w-prev.w,o.h-prev.h,o.rotation-prev.rotation].some(d=>Math.abs(d)>1e-6);});
    }
    else if(g.tool==='eraser'){edited=Boolean(g.edited);}
    else if(g.tool==='lasso'){
      if(!g.lassoMoved)this.selectPath(g.surface.page,g.points,true);
      else if(g.lassoPath==='rectangle'||g.points.length>=3)this.selectPath(g.surface.page,g.points);
      else this.selection.clear();
    }
    if(edited){this.changed(g.before);this.drawSidebar();}this.repaint();this.updateSelectionBar();if(g.tool==='eraser'&&this.plugin.settings.eraserAutoPrevious)this.setTool(this.previousTool);
    if(pending)this.queueExternalScratch(g,pending);
  }
  private scratchRoute():ScratchRoute|undefined {
    if(typeof this.app?.loadLocalStorage!=='function')return;
    const prefs=loadIinkPrefs(this.app),device=iinkDevice(Platform);
    const iink=useExternalScratch(prefs,device);
    const local=Platform.isAndroidApp?loadAndroidInkPrefs(this.app):undefined,ad=androidInkDevice(Platform);
    const android=local?.externalScratch===true&&canUseAndroidInk(local,ad);
    // Do not send to either provider if both are enabled, or fall back to local guessing.
    if(iink&&android)return {id:'conflicting-providers'};
    if(android&&local)return {id:'android:'+JSON.stringify(local),classify:(points,signal)=>{
      const stroke=androidGestureTrajectory(points);
      return stroke?androidInkClassifyGesture({prefs:local,device:ad,stroke,locale:local.gestureLocale,hasLocalTarget:true,signal},browserAndroidInkRuntime(this.app,this.contentEl.win)):Promise.resolve(false);
    }};
    if(iink)return {id:'iink:'+device+':'+JSON.stringify(prefs),classify:(points,signal)=>
      classifyExternalScratch({prefs,device,points,hasLocalTarget:true,signal},browserIinkRuntime(this.app,this.contentEl.win))};
  }
  private scratchAction(g:Gesture,trace:ScratchTrace,ink:Item):ScratchAction|undefined {
    const draft=g.scratch,origin=g.surface.page;
    if(!draft||draft.book!==this.book||origin!==this.page||origin.locked)return;
    const targets=scratchTargetIds(ink,origin.items,draft.before,o=>this.renderer.strokeOutline(o));
    const text=draft.text&&this.plugin.settings.scratchText===true
      ?scratchTextMatch(this.contentEl.doc,trace,origin.items,draft.text,o=>{
        if(o.id===this.inlineEditingId||!g.surface.visible)return null;
        const vector=g.surface.vectorInk;
        return vector.el.classList.contains('pb-vector-hidden')?undefined:vector.textSource(o);
      }):null;
    if(text&&text!=='ambiguous'&&!targets.size&&(!draft.route||!coveredByTape(text.item,origin.items)))return {marks:[],text:{item:text.item,before:text.item.text,after:text.text}};
    if(!text&&targets.size&&this.plugin.settings.scratchErase===true){
      const marks=origin.items.filter(o=>targets.has(o.id));
      if(!draft.route||marks.every(o=>!coveredByTape(o,origin.items)))return {marks};
    }
  }
  private applyScratchAction(page:Page,action:ScratchAction,provisional?:Item){
    if(action.text)action.text.item.text=action.text.after;
    const removed=new Set(action.marks);if(provisional)removed.add(provisional);
    if(removed.size){page.items=page.items.filter(o=>!removed.has(o));for(const o of removed)this.selection.delete(o.id);}
  }
  private queueExternalScratch(g:Gesture,{route,trace,ink,action}:{route:ScratchRoute;trace:ScratchTrace;ink:Item;action:ScratchAction}){
    const page=g.surface.page,book=this.book,revision=this.selectionImageRevision,doc=this.contentEl.doc,ownUndo=g.before;
    if(!route.classify||!ownUndo)return;
    const valid=()=>!this.closed&&this.valid&&!this.gesture&&!this.inlineEditor&&this.tool==='pen'&&!this.reading&&!doc.hidden
      &&this.book===book&&this.page===page&&!page.locked&&this.contentEl.doc===doc&&this.selectionImageRevision===revision
      &&this.undoStack.at(-1)===ownUndo&&this.scratchRoute()?.id===route.id
      &&page.items.includes(ink)&&action.marks.every(o=>page.items.includes(o)&&!o.locked)
      &&(!action.marks.length||this.plugin.settings.scratchErase===true)
      &&(!action.text||this.plugin.settings.scratchText===true&&page.items.includes(action.text.item)&&!action.text.item.locked&&action.text.item.text===action.text.before);
    this.externalScratch??=new PendingExternalScratch();
    this.externalScratch.enqueue(trace.points,route.classify,valid,()=>{
      // The first commit already put the exact pre-stroke snapshot on Undo.
      this.applyScratchAction(page,action,ink);this.changed();this.drawSidebar();this.repaint();this.updateSelectionBar();
    });
  }
  private autoShape(g:Gesture,holding=false){const o=recognizeShape(g.points,this.color,this.width,g.tool==='pen'?{allowed:BASIC_PEN_SHAPES,minDiagonal:20/(g.zoomInput?.zoom??this.zoom)}:undefined);if(!o)return null;setShapeFill(o,g.tool==='shape'?this.shapeDraftFill():{mode:'none'});this.applyAutoShapePen(o);if(this.ink.alignShapes&&!(holding&&o.shape==='line')){for(const existing of g.surface.page.items.filter(o=>o.kind==='shape')){for(const x of[existing.x,existing.x+existing.w])if(Math.abs(o.x-x)<6/this.zoom)o.x=x;for(const y of[existing.y,existing.y+existing.h])if(Math.abs(o.y-y)<6/this.zoom)o.y=y;}}return o;}
  private adjustHeldShape(g:Gesture,pt:Point){
    if(!g.holdShape)return;
    const result=moveHeldShape(g.holdShape,pt);if(!result)return;
    g.snapped=result.shape;g.holdMarker=result.marker;
  }
  private scheduleShape(g:Gesture,pt:Point,eventTime:number){
    if(g.ruler||g.tool==='pen'&&(this.ink.autoShape===false||this.ink.straight))return;
    const held=g.holdPoint;if(held&&Math.hypot(pt[0]-held[0],pt[1]-held[1])<AUTO_SHAPE_MOVE_THRESHOLD/(g.zoomInput?.zoom??this.zoom))return;
    if(this.shapeTimer!==undefined)this.contentEl.win.clearTimeout(this.shapeTimer);
    g.holdPoint=[...pt];g.snapped=undefined;
    this.shapeTimer=this.contentEl.win.setTimeout(()=>{
      this.shapeTimer=undefined;if(this.gesture!==g||g.ending)return;
      if(g.scratch){
        if(g.scratch.route){
          const tentative=externalScratchTrace(g.points,g.scratch.zoom);
          if(tentative&&this.scratchAction(g,tentative,this.inkStroke(g.points)))return;
        }else if(detectScratch(g.points,g.scratch.zoom,eventTime-g.scratch.started))return;
      }
      const candidate=this.autoShape(g,true);if(!candidate)return;
      g.holdShape=startHeldShape(candidate,g.last,g.zoomInput?.zoom??this.zoom);
      if(!g.holdShape)return;
      this.adjustHeldShape(g,g.last);
      this.paintUI(g.surface);
    },550);
  }
  private makeShape(a:Point,b:Point,lastMoved=this.gesture?.lastMoved??performance.now(),align=true):Item{b=[...b];if(align&&this.ink.alignShapes&&(!this.ink.holdToSnap||performance.now()-lastMoved>350)){for(const o of this.page.items.filter(o=>o.kind==='shape')){for(const x of[o.x,o.x+o.w])if(Math.abs(b[0]-x)<8/this.zoom)b[0]=x;for(const y of[o.y,o.y+o.h])if(Math.abs(b[1]-y)<8/this.zoom)b[1]=y;}}if(this.shape==='ellipse'&&this.circleDraft){const dx=b[0]-a[0],dy=b[1]-a[1],side=Math.max(Math.abs(dx),Math.abs(dy));b=[a[0]+(dx<0?-side:side),a[1]+(dy<0?-side:side),b[2]];}const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.max(1,Math.abs(a[0]-b[0])),h=Math.max(1,Math.abs(a[1]-b[1]));const o:Item={...item('shape',x,y,w,h,this.color),shape:this.shape,...(this.shape==='ellipse'&&!this.circleDraft?{ellipseAxes:true as const}:{}),width:this.width,strokeStyle:this.ink.style,points:[[a[0]-x,a[1]-y,.5],[b[0]-x,b[1]-y,.5]]};setShapeFill(o,this.shapeDraftFill());return o;}
  private applyAutoShapePen(o:Item){
    o.pen=this.pen;
    // The dedicated Auto Shape toolbar must not discard the chosen tip.
    const favorite=this.editingFavorite?this.activePenFavorite?.draft:undefined;
    const nib=normalizedNib(o.pen,favorite?.ink.nib??this.penNib);
    const profile=favorite?.ink??(nib==='flat'||nib==='gel'?this.plugin.settings.inkNibProfiles[nib]:this.ink);
    o.ink={...(profile??DEFAULT_INK),nib};
    if(nib==='flat'||nib==='gel')o.ink.style='solid';
    o.strokeStyle=o.ink.style;
    if(o.pen==='pencil')o.pencilTexture='grain';
    if(o.pen==='highlighter'&&nib==='flat')o.rectHighlighter=true;
    o.opacity=o.pen==='highlighter'?.3:o.pen==='pencil'?.72:1;
  }
  private fittedShape(g:Gesture){
    const o=fitFreeShape(g.points,this.color,this.width,g.zoomInput?.zoom??this.zoom);
    if(!o)return null;
    setShapeFill(o,this.shapeDraftFill());this.applyAutoShapePen(o);
    return o;
  }
  private tapeStamp(x:number,y:number){return item('tape',x,y,DEFAULT_TAPE_WIDTH,DEFAULT_TAPE_HEIGHT,this.tapeColor);}
  private tapeForGesture(g:Gesture):Item{
    g.edited||=Math.hypot(g.last[0]-g.start[0],g.last[1]-g.start[1])>3/this.zoom;
    if(!g.edited)return g.tapePreview??this.tapeStamp(g.start[0],g.start[1]);
    if(!this.tapeStraight){
      const o=stroke(g.points,this.tapeColor,DEFAULT_TAPE_HEIGHT,'ballpoint');
      return {...o,kind:'tape',opacity:1};
    }
    const x=Math.min(g.start[0],g.last[0]),y=Math.min(g.start[1],g.last[1]),
      w=Math.max(20,Math.abs(g.start[0]-g.last[0])),h=Math.max(DEFAULT_TAPE_HEIGHT,Math.abs(g.start[1]-g.last[1]));
    return item('tape',x,y,w,h,this.tapeColor);
  }
  private queueErase(g:Gesture,from:Point,to:Point){
    (g.eraseQueue??=[]).push({from,to});
    if(g.erasePending)return;
    g.erasePending=this.drainErase(g).catch(error=>{if(this.gesture===g){g.eraseQueue=[];console.error('Penbook',error);new Notice(errorText(error));}}).finally(()=>{g.erasePending=undefined;});
  }
  private async drainErase(g:Gesture){
    while(this.gesture===g&&g.eraseQueue?.length){
      // Combine pointer events once per frame; only one geometry job is in flight.
      await new Promise<void>(resolve=>this.contentEl.win.requestAnimationFrame(()=>resolve()));
      if(this.gesture!==g)return;
      const segments=g.eraseQueue.splice(0,32),page=g.surface.page,radius=this.eraserSize;
      let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
      for(const segment of segments)for(const p of[segment.from,segment.to]){x=Math.min(x,p[0]-radius);y=Math.min(y,p[1]-radius);right=Math.max(right,p[0]+radius);bottom=Math.max(bottom,p[1]+radius);}
      const intersects=(o:Item)=>{const a=o.rotation*Math.PI/180,rw=(Math.abs(o.w*Math.cos(a))+Math.abs(o.h*Math.sin(a)))/2,rh=(Math.abs(o.w*Math.sin(a))+Math.abs(o.h*Math.cos(a)))/2,cx=o.x+o.w/2,cy=o.y+o.h/2,pad=(o.width??3)*8;return cx+rw+pad>=x&&cx-rw-pad<=right&&cy+rh+pad>=y&&cy-rh-pad<=bottom;};
      if(this.plugin.settings.eraserOnly==='tape'){
        const next=page.items.filter(o=>o.locked||o.kind!=='tape'||!intersects(o)||!segments.some(({from,to})=>{const steps=Math.max(1,Math.ceil(Math.hypot(to[0]-from[0],to[1]-from[1])/Math.max(2,radius/2)));for(let i=1;i<=steps;i++)if(contains(o,from[0]+(to[0]-from[0])*i/steps,from[1]+(to[1]-from[1])*i/steps,radius))return true;return false;}));
        if(next.length!==page.items.length){page.items=next;g.edited=true;this.repaintEraserRegion(g.surface,x,y,right-x,bottom-y);}continue;
      }
      const items=page.items.filter(o=>!o.locked&&o.kind==='stroke'&&(this.plugin.settings.eraserOnly!=='highlighter'||o.pen==='highlighter')&&intersects(o)).map(item=>{
        let outline=g.eraseOutlines!.get(item.id);if(!outline){outline=this.renderer.strokeOutline(item);g.eraseOutlines!.set(item.id,outline);}return{item,outline};
      });
      if(!items.length)continue;
      const result=await this.backgroundEraser.execute({session:g.eraseSession,items,segments,radius,standard:this.plugin.settings.eraserPrecision==='standard',whole:this.plugin.settings.eraser==='stroke'});
      if(this.gesture!==g||!this.book.pages.includes(page))return;
      if(result.changes.length){
        const changes=new Map(result.changes.map(change=>[change.id,change.items]));
        page.items=page.items.flatMap(o=>{const replacement=changes.get(o.id);if(!replacement)return[o];g.erasedStrokes!.add(o.id);if(!replacement.length){const a=o.rotation*Math.PI/180,rw=(Math.abs(o.w*Math.cos(a))+Math.abs(o.h*Math.sin(a)))/2,rh=(Math.abs(o.w*Math.sin(a))+Math.abs(o.h*Math.cos(a)))/2,pad=(o.width??3)*8;x=Math.min(x,o.x+o.w/2-rw-pad);y=Math.min(y,o.y+o.h/2-rh-pad);right=Math.max(right,o.x+o.w/2+rw+pad);bottom=Math.max(bottom,o.y+o.h/2+rh+pad);}return replacement.map(({item,clip})=>{this.renderer.cacheClip(item,clip);const outline=g.eraseOutlines!.get(o.id);if(outline)this.renderer.cacheOutline(item,outline);return item;});});
        g.edited=true;this.repaintEraserRegion(g.surface,x,y,right-x,bottom-y);
      }
    }
  }
  private async finishEraser(g:Gesture){
    await g.erasePending;
    if(this.gesture!==g)return;
    try{
      const page=g.surface.page,items=page.items.filter(o=>o.kind==='stroke'&&g.erasedStrokes?.has(o.id)).map(item=>({item,outline:g.eraseOutlines!.get(item.id)??this.renderer.strokeOutline(item)}));
      if(items.length){
        const result=await this.backgroundEraser.execute({session:g.eraseSession,items,segments:[],radius:this.eraserSize,standard:false,whole:false,split:true});
        if(this.gesture!==g||!this.book.pages.includes(page))return;
        const changes=new Map(result.changes.map(change=>[change.id,change.items]));
        page.items=page.items.flatMap(o=>(changes.get(o.id)??[{item:o,clip:undefined}]).map(({item,clip})=>{if(clip!==undefined)this.renderer.cacheClip(item,clip);return item;}));
      }
    }catch(error){if(this.gesture===g){console.error('Penbook',error);new Notice(errorText(error));}}
    if(this.gesture===g){g.finalized=true;void this.run(()=>this.finishGesture(true));}
  }
  private updateSelectionBar(){
    if(this.contextEl?.isConnected)this.drawContext();
  }
  private currentContour(){
    if(this.tool!=='lasso'||!this.contourEdit||this.page.locked||this.selection.size!==1||!this.selection.has(this.contourEdit))return;
    const o=this.page.items.find(item=>item.id===this.contourEdit);
    return o&&canEditContour(o)?o:undefined;
  }
  private queueSelectionTools(){
    if(this.selectionToolsFrame!==undefined||!this.selectionBar?.isConnected)return;
    this.selectionToolsFrame=this.contentEl.win.requestAnimationFrame(()=>{this.selectionToolsFrame=undefined;this.placeSelectionTools();});
  }
  private placeSelectionTools(){
    const bar=this.selectionBar,surface=this.surfaces.find(s=>s.page===this.page);
    if(!bar?.isConnected)return;
    if(this.tool!=='lasso'||this.reading||!surface?.sheet.isConnected||!this.stage?.isConnected||!this.selection.size){bar.hidden=true;return;}
    const f=this.selectionFrame();if(!f){bar.hidden=true;return;}
    bar.hidden=false;const view=this.stage.getBoundingClientRect(),root=this.root.getBoundingClientRect(),page=surface.sheet.getBoundingClientRect();
    bar.setCssProps({maxWidth:`${Math.max(0,view.width-12)}px`});
    const size=bar.getBoundingClientRect(),sx=page.width/surface.page.width,sy=page.height/surface.page.height,c=Math.cos(f.angle),s=Math.sin(f.angle);
    const points=[[-f.w/2,-f.h/2],[f.w/2,-f.h/2],[-f.w/2,f.h/2],[f.w/2,f.h/2]];
    const mapped=points.map(([x,y])=>[page.left+(f.cx+x*c-y*s)*sx,page.top+(f.cy+x*s+y*c)*sy]);
    const actual={left:Math.min(...mapped.map(p=>p[0])),right:Math.max(...mapped.map(p=>p[0])),top:Math.min(...mapped.map(p=>p[1])),bottom:Math.max(...mapped.map(p=>p[1]))};
    if(!this.currentContour()){
      const offset=f.h/2+28/this.zoom,x=page.left+(f.cx-offset*s)*sx,y=page.top+(f.cy+offset*c)*sy,r=13;
      actual.left=Math.min(actual.left,x-r);actual.right=Math.max(actual.right,x+r);actual.top=Math.min(actual.top,y-r);actual.bottom=Math.max(actual.bottom,y+r);
    }
    const at=selectionToolbarPlacement(view,root,actual,size.width,size.height,page.left+f.cx*sx);
    if(!at){bar.hidden=true;return;}
    bar.setCssProps({left:`${at.left-root.left}px`,top:`${at.top-root.top}px`});bar.toggleClass('pb-selection-float-docked',at.edge);
  }
  private liveSelectionWidth(panel:HTMLElement,close:()=>void,page:Page,widths:Item[],stable:()=>boolean,apply:(targets:Item[],width:number)=>void){
    const targets=new Set(widths),events=new AbortController(),{signal}=events,win=panel.win;
    const itemWidth=(o:Item)=>o.width??(o.kind==='shape'?2:o.kind==='tape'?24:3);
    let revision=this.selectionImageRevision;
    const selectedCount=this.selection.size;
    const valid=()=>this.valid&&!this.closed&&this.tool==='lasso'&&!this.reading&&!page.locked&&this.page===page&&
      this.selectionImageRevision===revision&&this.selection.size===selectedCount&&widths.every(o=>this.selection.has(o.id));
    const canCommit=()=>valid()&&stable()&&widths.every(o=>!o.locked&&!o.pdfNative&&!o.pdfMarkup&&!o.frozenInk)&&
      editableSelection(page.items,this.selection).filter(o=>targets.has(o)).length===widths.length;
    let draft:typeof this.widthPreview,frame:number|undefined,pointer:number|undefined;
    const keys=new Set<string>(),rangeKeys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown']);
    const finish=(commit:boolean)=>{
      if(frame!==undefined){win.cancelAnimationFrame(frame);frame=undefined;}
      if(!draft)return;
      const {width}=draft;
      if(this.widthPreview===draft)this.widthPreview=undefined;
      draft=undefined;
      if(commit&&canCommit()){apply(widths.filter(o=>itemWidth(o)!==width),width);revision=this.selectionImageRevision;}
      this.repaint();
    };
    const dismiss=(commit:boolean)=>{finish(commit);close();};
    this.dismissWidthEditor=dismiss;
    const n=itemWidth(widths[0]);
    const {range,set:setControls}=widthSlider(panel,t("线宽"),n,.5,30,.5,width=>{
      if(!valid()||!Number.isFinite(width)||width<.5||width>30)return;
      this.widthPreview=draft={page,width,targets,valid};this.repaint();
    },{typedCommit:()=>finish(true)});
    range.addEventListener('pointerdown',e=>{if(e.button===0)pointer=e.pointerId;},{signal});
    range.addEventListener('keydown',e=>{if(rangeKeys.has(e.key))keys.add(e.key);},{signal});
    range.addEventListener('change',()=>{if(pointer===undefined&&!keys.size)finish(true);},{signal});
    win.addEventListener('pointerup',e=>{
      if(pointer!==e.pointerId)return;
      pointer=undefined;
      // Let browsers dispatch the final native range input/change first.
      frame=win.requestAnimationFrame(()=>{frame=undefined;finish(true);});
    },{capture:true,signal});
    win.addEventListener('pointercancel',e=>{
      if(pointer!==e.pointerId)return;
      pointer=undefined;finish(false);setControls(itemWidth(widths[0]));
    },{capture:true,signal});
    win.addEventListener('keyup',e=>{if(keys.delete(e.key)&&!keys.size)finish(true);},{capture:true,signal});
    range.addEventListener('blur',()=>{if(pointer===undefined){keys.clear();finish(true);}},{signal});
    return (commit:boolean)=>{
      events.abort();
      if(this.dismissWidthEditor===dismiss)this.dismissWidthEditor=undefined;
      finish(commit);
    };
  }
  private drawObjectTools(host:HTMLElement,objects:Item[]){
    const editable=this.page.locked?[]:editableSelection(this.page.items,this.selection),ids=new Set(this.selection),page=this.page;
    const stable=()=>this.page===page&&ids.size===this.selection.size&&objects.every(o=>this.selection.has(o.id)&&page.items.includes(o));
    const apply=(targets:Item[],change:(o:Item)=>void)=>{
      if(!targets.length||!stable()||page.locked||targets.some(o=>o.locked||!page.items.includes(o)))return;
      const before=this.snapshot();targets.forEach(change);this.changed(before);this.repaint();this.drawSidebar();
    };
    const add=(title:string,path:string,fn:(b:HTMLButtonElement)=>void,kind?:string,grid:24|256=256)=>{
      const b=this.button(host,'',title,()=>fn(b));b.removeAttribute('aria-pressed');pathIcon(b,path,21,grid);if(kind)b.addClass(kind);return b;
    };
    const colorable=editable.filter(o=>o.kind!=='image'),shapes=selectedLocalShapes(page.items,this.selection),fills=shapes.length>0&&shapes.every(canFillShape);
    if(colorable.length){
      const color=add(fills?t("修改描边和填充颜色"):t("修改选区颜色"),fills?SELECTION_ICONS.fill:ICONS.palette,b=>inkPalette(b,{
        title:fills?t("描边和填充"):t("选区颜色"),value:colorable[0].color,presets:this.plugin.settings.presetColors,history:this.plugin.settings.colorHistory,
        choose:value=>apply(colorable.filter(o=>o.color!==value),o=>o.color=value),save:()=>void this.plugin.saveSettings(),
        extra:fills?(panel,close)=>{
          const first=shapeFillStyle(shapes[0]),initial=shapes.every(o=>sameShapeFill(first,shapeFillStyle(o)))?first:undefined;
          this.shapeFillControls(section(panel,t("填充")),t("选区填充"),initial,shapes[0].color,value=>{
            close();apply(shapes.filter(o=>!sameShapeFill(shapeFillStyle(o),value)),o=>setShapeFill(o,value));
          });
        }:undefined
      }),'pb-object-swatch');
      color.setCssProps({'--pb-selected-color':colorable[0].color,'--pb-selected-contrast':selectionSwatchInk(colorable[0].color)});
    }
    if(objects.length===1&&editable.length===1&&editable[0].kind==='sticky'&&!editable[0].pdfNative){
      const note=editable[0];
      add(t("更改所选便签外形"),TOOLBAR_ICONS.sticky[stickyShape(note.stickyShape)],b=>popover(b,(panel,close)=>{
        panelHeader(panel,t("便签外形"),close);
        for(const [value,name] of Object.entries(STICKY_SHAPES))row(panel,t(name),()=>{
          close();const style=stickyShape(value);
          if(stickyShape(note.stickyShape)===style)return;
          apply([note],o=>{
            if(style==='square')delete o.stickyShape;else o.stickyShape=style;
            this.recentSticky=rememberStickyStyle(this.recentSticky,style,o.backgroundColor??'#fff2a8');
          });
        });
      }),undefined,24);
    }
    // Frozen post-erasure outlines and solid tape rectangles have no adjustable line width.
    const widths=editable.filter(o=>!o.pdfNative&&!o.pdfMarkup&&!o.frozenInk&&(o.kind==='stroke'||o.kind==='shape'||o.kind==='tape'&&!!o.points?.length));
    if(widths.length||shapes.length)add(shapes.length?t("修改图形线条"):t("修改选区线宽"),SELECTION_ICONS.lineWeight,b=>{
      let end:((commit:boolean)=>void)|undefined;
      popover(b,(panel,close)=>{
        panelHeader(panel,shapes.length?t("图形线条"):t("选区线宽"),close);
        if(widths.length)end=this.liveSelectionWidth(panel,close,page,widths,stable,(targets,width)=>apply(targets,o=>o.width=width));
        if(shapes.length){
          let style:Item['strokeStyle'];
          const first=shapes[0].strokeStyle??'solid',same=shapes.every(o=>(o.strokeStyle??'solid')===first);
          const label=panel.createEl('label',{text:t("线型")}),choice=label.createEl('select',{attr:{'aria-label':t("线型")}});
          if(!same)choice.createEl('option',{text:t("多种线型"),attr:{value:'',disabled:'disabled'}});
          for(const [value,text] of [['solid',t("实线")],['dashed',t("虚线")],['dotted',t("点线")]])choice.createEl('option',{text,attr:{value}});
          choice.value=same?first:'';
          choice.onchange=()=>{const v=choice.value;if(v==='solid'||v==='dashed'||v==='dotted')style=v;};
          row(panel,t("应用线型"),()=>{close();if(style)apply(shapes.filter(o=>(o.strokeStyle??'solid')!==style),o=>o.strokeStyle=style);});
        }
      },()=>end?.(true));
    },undefined,24);
    if(editable.length===1&&objects.length===1&&canEditContour(editable[0])){
      const active=Boolean(this.currentContour());add(active?t("完成轮廓"):t("编辑轮廓"),active?UI_ICONS.check:SELECTION_ICONS.contour,b=>{if(!stable())return;this.contourEdit=active?undefined:editable[0].id;b.blur();this.updateSelectionBar();this.repaint();});
    }
    const wire=objects.length===1?objects[0]:undefined;
    if(wire&&editable.length&&validConnector(wire.connector)){
      const mode=this.bendEdit?.id===wire.id?this.bendEdit:undefined;
      add(mode?t("完成折点编辑"):t("编辑连接线折点"),mode?UI_ICONS.check:SELECTION_ICONS.bends,()=>{
        if(!stable())return;this.bendEdit=mode?undefined:{id:wire.id};this.updateSelectionBar();this.repaint();
      },undefined,mode?256:24);
      if(mode){
        if((wire.connector.bends?.length??0)<MAX_CONNECTOR_BENDS)add(t("添加折点"),ICONS.plus,()=>{if(stable())this.addDefaultConnectorBend(wire);});
        if(mode.index!==undefined)add(t("删除选中折点"),ICONS.delete,()=>{if(stable())this.removeConnectorBend(wire);});
      }
    }
    if(editable.length===1&&objects.length===1&&canLabelShape(editable[0])&&!editable[0].group){
      const shape=editable[0];add(shapeLabelText(shape)?t("编辑形状文字"):t("添加形状文字"),ICONS.text,()=>{if(stable())this.editShapeLabel(shape);});
    }
    if(editable.length)add(t("剪切选区"),SELECTION_ICONS.scissors,()=>{if(stable())void this.executeShortcut('cut',false,this.root);},'pb-selection-divider');
    if(editable.length)add(t("复制选区副本"),SELECTION_ICONS.duplicate,()=>{if(stable())void this.executeShortcut('duplicate',false,this.root);},undefined,24);
    if(editable.length)add(t("删除选区（可撤销）"),ICONS.delete,()=>{if(stable())void this.executeShortcut('delete',false,this.root);},'pb-selection-danger');
    add(t("更多对象操作"),ICONS.more,b=>popover(b,(panel,close)=>{
      panelHeader(panel,t("选中对象"),close);const list=panel.createDiv('pb-selection-more');this.drawSelectionActions(list,true);
      list.addEventListener('click',e=>{const target=e.target;if(target&&'closest' in target&&(target as Element).closest('button'))close();});
      this.button(list,'','取消选区',()=>{close();this.contourEdit=undefined;this.selection.clear();this.updateSelectionBar();this.repaint();}).setText(t("取消选区"));
    }));
  }
  private drawSelectionActions(host=this.selectionBar,expanded=false){
    if(!host)return;
    const focused=host.contains(host.doc.activeElement)?host.doc.activeElement?.getAttribute('aria-label'):undefined;
    const objects=this.page?.items.filter(o=>this.selection.has(o.id))??[];
    if(!expanded&&(!objects.length||this.tool!=='lasso'||this.reading)){host.hidden=true;return;}
    host.empty();if(!objects.length)return;
    if(!expanded){
      this.drawObjectTools(host,objects);
      const buttons=Array.from(host.querySelectorAll('button')),remembered=focused?buttons.find(b=>b.getAttribute('aria-label')===focused):undefined;
      buttons.forEach(b=>b.tabIndex=b===(remembered??buttons[0])?0:-1);
      remembered?.focus({preventScroll:true});return;
    }
    host.createSpan({text:t("{0} 个对象",objects.length)});
    const mutate=(fn:()=>void)=>{if(this.page.locked){new Notice(t("请先解锁页面"));return;}const before=this.snapshot();fn();this.changed(before);this.repaint();this.drawSidebar();};
    if(this.tool==='lasso'&&objects.length===1&&!this.page.locked&&canEditContour(objects[0])){
      const active=Boolean(this.currentContour()),label=active?t("完成轮廓"):t("编辑轮廓");
      this.button(host,'',label,()=>{this.contourEdit=active?undefined:objects[0].id;this.updateSelectionBar();this.repaint();},active).setText(label);
    }
    const editable=editableSelection(this.page.items,this.selection);
    this.button(host,t("复制"),'复制选区',()=>this.copySelection());this.button(host,t("粘贴"),'粘贴选区',()=>this.pasteSelection());
    if(editable.length)this.button(host,t("删除"),'删除选区（可撤销）',()=>mutate(()=>{const removing=new Set(editable);this.page.items=this.page.items.filter(o=>!removing.has(o));this.selection.clear();}));
    const colorable=editable.filter(o=>o.kind!=='image');if(colorable.length){const colorButton=this.button(host,t("颜色"),'修改选区颜色',()=>inkPalette(colorButton,{title:t("选区颜色"),value:colorable[0]?.color??this.color,presets:this.plugin.settings.presetColors,history:this.plugin.settings.colorHistory,choose:color=>mutate(()=>colorable.filter(o=>!o.locked).forEach(o=>o.color=color)),save:()=>void this.plugin.saveSettings()}));}
    const attached=objects.length===1?objects[0]:undefined;
    if(validConnector(attached?.connector)&&attached&&!attached.locked&&!this.page.locked){
      const bend=this.bendEdit;
      if(bend?.id===attached.id&&bend.index!==undefined){
        const move=this.button(host,t("移动折点"),'移动选定折点',()=>this.moveSelectedConnectorBend(attached));move.setText(t("移动折点"));
      }

      if(!attached.connector.bends?.length){const adjust=this.button(host,t("调整折段"),'调整连接线折段',()=>this.adjustConnector(attached));adjust.setText(t("调整折段"));}
    }else if(editable.length)this.button(host,t("变换"),'旋转、缩放与透明度',()=>this.transform());
    if(!this.page.locked&&selectedLocalShapes(this.page.items,this.selection).length){
      const style=this.button(host,t("图形样式"),'图形填充与翻转',()=>this.selectedShapePanel(style));style.setText(t("图形样式"));
    }
    if(objects.length>=2&&movableUnits(this.page.items,this.selection).length>=2){const align=this.button(host,t("对齐"),'对齐与分布',()=>this.selectionLayout(align));align.setText(t("对齐"));}
    if(editable.length)this.button(host,t("置顶"),'移到顶层',()=>mutate(()=>{const moving=new Set(editable);this.page.items=[...this.page.items.filter(o=>!moving.has(o)),...editable];}));
    if(editable.length)this.button(host,t("置底"),'移到底层',()=>mutate(()=>{const moving=new Set(editable);this.page.items=[...editable,...this.page.items.filter(o=>!moving.has(o))];}));
    this.button(host,objects.every(o=>o.locked)?t("解锁"):t("锁定"),'锁定或解锁选区',()=>mutate(()=>{const locked=!objects.every(o=>o.locked);objects.forEach(o=>o.locked=locked);}));
    if(editable.length>1)this.button(host,t("组合"),'组合选区',()=>mutate(()=>{const group=uid();editable.forEach(o=>o.group=group);}));if(editable.some(o=>o.group))this.button(host,t("解组"),'取消组合',()=>mutate(()=>editable.forEach(o=>delete o.group)));
    if(objects.length===1&&editable.length===1){
      const object=objects[0],shape=canLabelShape(object)&&!object.group;
      this.button(host,shape?t("标签"):t("编辑"),shape?(shapeLabelText(object)?'编辑形状文字':'添加形状文字'):'编辑内容与样式',()=>this.editItem(object));
      if(object.kind==='image'&&!object.pdfNative){
        this.button(host,t("裁剪"),'裁剪图片',()=>this.cropImage(object));
        if(this.canCorrectPhoto(object))this.button(host,'','校正照片透视',()=>this.correctPhoto(object)).setText(t("校正透视"));
      }
    }
    this.button(host,t("移至页面"),'移动或复制选区到其他页',()=>this.transferObjects());
    const imageExport=this.button(host,t("导出"),'导出选区 PNG',()=>this.selectionPng());imageExport.setText(t("导出 PNG"));
    if(objects.some(o=>o.kind==='stroke')){
      const recognize=this.button(host,'','手写转文本',()=>this.recognizeInk('Text'));recognize.setText(t("手写转文本"));
      const math=this.button(host,'','数学识别',()=>this.recognizeInk('Math'));math.setText(t("数学识别"));
      if(Platform.isAndroidApp){const local=this.button(host,'','Android 本机手写转文字',()=>this.recognizeInk('Text','android'));local.setText(t("本机转文字"));}
    }
    if(editable.length&&editable.every(o=>o.kind==='tape')){const reveal=!editable.every(o=>o.revealed);const tape=this.button(host,reveal?t("揭开"):t("盖上"),reveal?'揭开所选胶带':'盖上所选胶带',()=>mutate(()=>editable.forEach(o=>o.revealed=reveal)));tape.setText(reveal?t("揭开"):t("盖上"));}
    if(editable.length&&editable.every(o=>o.kind==='sticky'))this.button(host,t("解决便签"),'标记或取消已解决',()=>mutate(()=>editable.forEach(o=>o.resolved=!o.resolved)));
  }
  private recognizeInk(task:IinkTask,provider:'iink'|'android'='iink'){
    const prefs=loadIinkPrefs(this.app),device=iinkDevice(Platform);
    const local=provider==='android'&&task==='Text'&&Platform.isAndroidApp?loadAndroidInkPrefs(this.app):undefined;
    if(provider==='android'){
      if(!local||!canUseAndroidInk(local,androidInkDevice(Platform))){new AndroidInkSettingsDialog(this.app,{externalGestureConfigured:()=>useExternalScratch(loadIinkPrefs(this.app),device)}).open();return;}
    }else if(!eligibleDevice(prefs,device)){new IinkSettingsDialog(this.app).open();return;}
    const page=this.page,book=this.book,revision=this.selectionImageRevision,selected=new Set(this.selection);
    const items=page.items.filter(o=>selected.has(o.id)),doc=this.contentEl.doc;
    let geometry:ReturnType<typeof snapshotSelectedInk>, geometryKey:string;
    try{
      if(page.locked||items.some(o=>o.locked)){new Notice(t("请先解锁页面和选中的笔迹。"));return;}
      geometry=snapshotSelectedInk(page,selected);geometryKey=JSON.stringify(geometry);
    }catch(error){new Notice(error instanceof IinkIssue?error.message:t("这些笔迹暂不能识别。"));return;}
    const current=()=>{
      if(this.closed||this.gesture||this.inlineEditor||this.contentEl.doc!==doc||doc.hidden||typeof this.app.workspace.getActiveViewOfType==='function'&&this.app.workspace.getActiveViewOfType(PenbookView)!==this||this.book!==book||this.page!==page||page.locked||this.selectionImageRevision!==revision||this.selection.size!==selected.size)return;
      if(items.some(o=>o.locked||!this.selection.has(o.id)))return;
      const now=page.items.filter(o=>selected.has(o.id));if(now.length!==items.length||now.some((o,i)=>o!==items[i]))return;
      try{if(JSON.stringify(snapshotSelectedInk(page,selected))===geometryKey)return{page,selected};}catch{/* Discard stale or hidden ink. */}
    };
    const replace=(text:string)=>{
      if(!current())return false;
      const points=items.flatMap(corners),left=Math.max(0,Math.min(...points.map(p=>p[0]))),top=Math.max(0,Math.min(...points.map(p=>p[1])));
      const right=Math.max(...points.map(p=>p[0])),width=Math.min(page.width,Math.max(240,right-left)),x=Math.min(left,page.width-width);
      const fontSize=22,ctx=ownerElement(this.contentEl.doc,'canvas').getContext('2d');let lines=0;
      if(ctx)ctx.font=fontSize+'px sans-serif';
      for(const paragraph of text.split('\n')){
        lines++;let span=0;
        for(const char of paragraph){const advance=ctx?.measureText(char).width??fontSize;if(span>0&&span+advance>Math.max(1,width-16)){lines++;span=0;}span+=advance;}
      }
      const height=Math.max(60,lines*fontSize*1.4+20),color=this.contrast(page.color);
      if(!Number.isFinite(height)||height>page.height){new Notice(t("识别文字太长，当前页放不下；原笔迹仍保留。可从预览复制结果。"));return false;}
      const replacement={...item('text',x,Math.min(top,Math.max(0,page.height-height)),width,height,color),text,fontSize,font:'sans-serif',lineHeight:1.4};
      const before=this.snapshot();
      const at=page.items.findIndex(o=>selected.has(o.id));
      page.items=page.items.filter(o=>!selected.has(o.id));page.items.splice(at,0,replacement);
      this.selection=new Set([replacement.id]);this.changed(before);this.repaint();this.drawSidebar();
      return true;
    };
    if(local)new AndroidInkTextDialog(this.app,{prefs:local,strokes:geometry.strokes,
      isCurrent:()=>!!current()&&JSON.stringify(loadAndroidInkPrefs(this.app))===JSON.stringify(local),
      apply:text=>{if(!replace(text))throw Error(t("页面或选区已变化，或文字超出页面。"));}}).open();
    else new IinkSelectionDialog(this.app,task,prefs,items.length,current,replace).open();
  }
  private selectionPng(){
    const page=this.page,book=this.book,revision=this.selectionImageRevision;
    const items=page.items.filter(o=>this.selection.has(o.id)),index=this.index;
    if(!items.length)return;
    const valid=()=>!this.closed&&!this.gesture&&this.book===book&&this.page===page&&this.selectionImageRevision===revision&&this.selection.size===items.length&&items.every(o=>this.selection.has(o.id));
    const dialog=new SelectionPngDialog(this.app,valid,(scale,background,signal)=>paintSelectionPng(this.contentEl.doc,page,book,items,scale,this.renderer,signal,
      background?(canvas,crop,current)=>this.pdfs.renderBackground(canvas,page,book,this.renderer,scale,current,crop):undefined),
      async blob=>{const data=new Uint8Array(await blob.arrayBuffer());if(!valid())throw Error(t("当前页或选区已变更，未写入图片。"));await this.plugin.writeBinary(`${this.safeName()}-第${index+1}页-选区.png`,data);});
    dialog.open();
  }
  private copySelection(objects=this.page.items.filter(o=>this.selection.has(o.id)),notify=true){if(!objects.length)return;this.clipboard=selectionClipboard(objects,this.book);if(notify)new Notice(t("选区已复制，可切换到其他 Penbook 笔记本粘贴。"));}
  private pasteSelection(){if(!this.clipboard)return;const before=this.snapshot(),copied=pasteItems(this.clipboard,this.book);this.page.items.push(...copied);this.selection=new Set(copied.map(o=>o.id));this.tool='lasso';this.changed(before);this.repaint();this.drawSidebar();this.drawToolbar();}
  private selectedShapePanel(anchor:HTMLElement){
    const book=this.book,page=this.page,ids=new Set(this.selection),original=selectedLocalShapes(page.items,ids);
    if(!original.length||page.locked||this.gesture)return;
    popover(anchor,(panel,close)=>{
      panel.setAttribute('aria-label',t("图形填充与翻转"));panelHeader(panel,t("图形样式"),close);
      const apply=(mode:ShapeFillStyle|FlipDirection|{type:ShapeType})=>{
        if(!panel.isConnected)return;
        const all=selectedLocalShapes(page.items,ids);
        if(!this.valid||this.closed||this.gesture||this.book!==book||this.page!==page||page.locked||
          this.selection.size!==ids.size||Array.from(ids).some(id=>!this.selection.has(id))||
          all.length!==original.length||all.some((o,i)=>o!==original[i])){close();return;}
        close();
        if(typeof mode==='string'){
          const next=flipSelectedShapes(all,mode);if(!next.length)return;
          const before=this.snapshot();
          this.selectionAngle=-this.selectionAngle;
          for(const [i,o] of all.entries()){const n=next[i];o.x=n.x;o.y=n.y;o.rotation=n.rotation;if(n.shapeMirror)o.shapeMirror=n.shapeMirror;else delete o.shapeMirror;}
          this.changed(before);this.repaint();this.drawSidebar();return;
        }
        if('type' in mode){
          if(ids.size!==1||all.length!==1)return;
          const o=all[0],next=replaceOrdinaryShape(o,mode.type);if(!next)return;
          const before=this.snapshot();
          delete o.points;delete o.ellipseAxes;Object.assign(o,next);
          this.contourEdit=undefined;this.changed(before);this.repaint();this.drawSidebar();return;
        }
        if(!all.every(canFillShape)||all.every(o=>sameShapeFill(shapeFillStyle(o),mode)))return;
        const before=this.snapshot();for(const o of all)setShapeFill(o,mode);
        this.changed(before);this.repaint();this.drawSidebar();
      };
      const type=ids.size===1&&original.length===1?ordinaryShapeType(original[0]):undefined;
      if(type){
        const block=section(panel,t("外形")),label=block.createEl('label',{text:t("图形类型")});
        const choice=label.createEl('select',{attr:{'aria-label':t("图形类型")}});
        for(const [value,text] of Object.entries(SHAPE_TYPES))choice.createEl('option',{text:t(text),attr:{value}});
        choice.value=type;
        const commit=block.createEl('button',{text:t("应用外形"),attr:{type:'button'}});
        commit.disabled=true;
        choice.addEventListener('change',()=>{commit.disabled=!isShapeType(choice.value)||choice.value===type;});
        commit.onclick=()=>{if(isShapeType(choice.value)&&choice.value!==type)apply({type:choice.value});};
      }
      const flips=section(panel,t("按页面方向翻转"));
      row(flips,t("水平翻转（左右）"),()=>apply('horizontal'));row(flips,t("垂直翻转（上下）"),()=>apply('vertical'));
      if(original.every(canFillShape)){
        const first=shapeFillStyle(original[0]),initial=original.every(o=>sameShapeFill(first,shapeFillStyle(o)))?first:undefined;
        this.shapeFillControls(section(panel,t("填充")),t("选区填充"),initial,original[0].color,apply);
      }else panel.createEl('p',{cls:'pb-panel-note',text:t("直线、箭头与折线是开放路径，包含它们的选区仅可翻转。")});
    });
  }
  private async transform(){const objects=editableSelection(this.page.items,this.selection);if(!objects.length)return;
    const v=await form(this.app,t("变换选区"),[{key:'rotate',name:t("旋转角度（增量）"),value:'0',type:'number'},{key:'scale',name:t("缩放比例 %"),value:'100',type:'number'},{key:'opacity',name:t("透明度 %"),value:String(Math.round(objects[0].opacity*100)),type:'number'}]);if(!v)return;
    const rotation=Number(v.rotate),scale=Number(v.scale)/100,opacity=Number(v.opacity)/100;if(!Number.isFinite(rotation)||!Number.isFinite(scale)||scale<.05||scale>20||!Number.isFinite(opacity)){new Notice(t("请输入有效的变换参数"));return;}
    const before=this.snapshot(),b=this.bounds(objects)!;const cx=b.x+b.w/2,cy=b.y+b.h/2,a=rotation*Math.PI/180;
    for(const o of objects){const dx=(o.x+o.w/2-cx)*scale,dy=(o.y+o.h/2-cy)*scale;Object.assign(o,resizedShapeWidth(o,o.w*scale,o.h*scale));o.w*=scale;o.h*=scale;o.x=cx+dx*Math.cos(a)-dy*Math.sin(a)-o.w/2;o.y=cy+dx*Math.sin(a)+dy*Math.cos(a)-o.h/2;o.rotation+=rotation;o.opacity=Math.max(0,Math.min(1,opacity));}
    this.changed(before);this.repaint();this.drawSidebar();
  }
  private tableFrame(g:Gesture){
    const {width,height}=g.surface.page;
    const clamp=(n:number,max:number)=>Math.max(0,Math.min(n,max));
    const x1=clamp(g.start[0],width),x2=clamp(g.last[0],width),y1=clamp(g.start[1],height),y2=clamp(g.last[1],height);
    const w=Math.abs(x2-x1),h=Math.abs(y2-y1);
    if(!Number.isFinite(w+h)||w*this.zoom<6||h*this.zoom<6)return;
    return {x:Math.min(x1,x2),y:Math.min(y1,y2),w,h};
  }
  private cancelTableDraft(){
    if(this.gesture?.tool==='table')void this.finishGesture(false);
    this.tablePicker?.abort();this.tablePicker=undefined;
  }
  private async chooseTableSize(anchor:HTMLButtonElement){
    this.cancelTableDraft();rememberAnchor(anchor);
    const picker=this.tablePicker=new AbortController(),current=this.tableDimensions;
    try{
      const values=await form(this.app,t("选择表格大小"),[{key:'rows',name:t("行数"),value:String(current.rows),type:'number'},{key:'columns',name:t("列数"),value:String(current.columns),type:'number'}],undefined,picker.signal,current);
      if(!values||picker.signal.aborted||this.closed||this.tool!=='table'||!anchor.isConnected)return;
      const count=(s:string,prev:number,max:number)=>Number.isFinite(Number(s))&&s.trim()!==''?Math.min(max,Math.max(1,Math.trunc(Number(s)))):prev;
      this.tableDimensions={rows:count(values.rows,current.rows,50),columns:count(values.columns,current.columns,30)};
      this.drawContext();this.contextEl.querySelector<HTMLElement>('[data-pb-table-size]')?.focus({preventScroll:true});
    }finally{if(this.tablePicker===picker)this.tablePicker=undefined;}
  }
  private insertTable(surface:Surface,frame:NonNullable<ReturnType<PenbookView['tableFrame']>>){
    const {page}=surface;
    if(!this.valid||this.closed||page!==this.page||page.locked||!surface.sheet.isConnected||this.contentEl.doc.hidden||!this.isReadingActive())return;
    const o={...item('table',frame.x,frame.y,frame.w,frame.h,this.color),...this.tableDimensions,width:1.5},before=this.snapshot();
    page.items.push(o);this.selection=new Set([o.id]);this.changed(before);this.setTool('lasso');this.repaint();this.drawSidebar();
  }
  private async insertObject(kind:'text'|'sticky'|'link',p:Point){
    if(this.page.locked)return;rememberAnchor(this.penButtons.get(kind==='sticky'?'sticky':'text')??null);
    if(kind==='text'||kind==='sticky'){
      const {pinned,...style}=this.textStyle,w=Math.min(kind==='sticky'?220:320,this.page.width-16),x=Math.max(0,Math.min(p[0],this.page.width-w)),y=Math.max(0,Math.min(p[1],this.page.height-140));
      const object:Item={...item(kind,x,y,w,kind==='sticky'?140:100,kind==='sticky'?this.contrast(this.stickyColor):this.color),...style,text:'',backgroundColor:kind==='sticky'?this.stickyColor:undefined,...(kind==='sticky'&&this.stickyShape!=='square'?{stickyShape:this.stickyShape}:{})};
      const page=this.page,book=this.book;this.inlineText(object,(text,height,handoff)=>{if(!text.trim()||this.closed||this.book!==book||this.page!==page||page.locked)return;const before=this.snapshot(),{pinned,...style}=this.textStyle;Object.assign(object,style,{text,color:kind==='sticky'?this.contrast(object.backgroundColor??this.stickyColor):this.color});if(kind==='sticky')this.recentSticky=rememberStickyStyle(this.recentSticky,object.stickyShape,object.backgroundColor);object.h=object.bh=Math.max(object.h,height,kind==='sticky'?140:60,text.split('\n').length*style.fontSize*style.lineHeight+20);page.items.push(object);this.selection=new Set([object.id]);this.changed(before);if(!handoff&&(kind!=='text'||!pinned))this.setTool('lasso');this.repaint();this.drawSidebar();});return;
    }
    const v=await form(this.app,t("插入链接"),[{key:'text',name:t("内容"),value:''},{key:'target',name:t("笔记路径、页面链接或 URL"),value:''}]);
    if(!v||!v.text.trim())return;const{pinned,...style}=this.textStyle;
    const o={...item('link',p[0],p[1],Math.min(320,Math.max(100,this.page.width-p[0]-20)),60,this.color),...style,text:v.text,target:v.target};
    const before=this.snapshot();this.page.items.push(o);this.selection=new Set([o.id]);this.changed(before);this.setTool('lasso');this.repaint();this.drawSidebar();
  }
  private inlineRenderedItem(o:Item){
    // Editing a label hides only the prior lettering, not the shape itself.
    return o.kind==='shape'&&o.id===this.inlineEditingId?{...o,shapeLabel:undefined}:o;
  }
  private editShapeLabel(o:Item){
    this.inlineEditor?.finish(true,true);
    const page=this.page,book=this.book,revision=this.selectionImageRevision;
    if(!canLabelShape(o)||page.locked||o.locked||o.group||this.reading||this.closed||!page.items.includes(o))return;
    const frame=shapeLabelFrame(o);if(!frame){new Notice(t("图形内部没有足够的文字区域，请先放大图形。"));return;}
    this.contourEdit=undefined;
    this.inlineText(o,text=>{
      if(this.closed||!this.valid||this.book!==book||this.page!==page||page.locked||o.locked||o.group||
        !page.items.includes(o)||this.selectionImageRevision!==revision)return;
      const next=sanitizeShapeLabel(text);
      if(next===shapeLabelText(o))return;
      const before=this.snapshot();
      if(next||o.pdfAnnotationId)o.shapeLabel=next;else delete o.shapeLabel;
      this.changed(before);this.repaint();this.drawSidebar();
    },undefined,frame);
  }
  private async editItem(o:Item,point?:Point,highlight?:[number,number]){
    if(o.pdfNative||o.pdfMarkup&&!['text','sticky'].includes(o.kind)){
      if(o.locked||this.page.locked){new Notice(t("请先解锁对象或页面"));return;}
      const metadata=o.pdfNative??o.pdfMarkup!,book=this.book,page=this.page,value=await form(this.app,t("PDF 批注 · {0}",metadata.subtype),[{key:'contents',name:t("批注备注"),value:o.text??o.pdfMarkup?.contents??'',type:'textarea'},{key:'author',name:t("作者"),value:metadata.author??''},{key:'subject',name:t("主题"),value:metadata.subject??''}]);
      if(!value||this.book!==book||!page.items.includes(o))return;const before=this.snapshot();if(o.pdfNative)o.text=value.contents;else o.pdfMarkup!.contents=value.contents;metadata.author=value.author;if(value.subject||metadata.subject!==undefined)metadata.subject=value.subject;this.changed(before);this.repaint();this.drawSidebar();return;
    }
    if(o.kind==='table'){
      if(o.locked||this.page.locked){new Notice(t("请先解锁对象或页面"));return;}
      const p=point&&localPoint(o,point[0],point[1]),cell=p?[Math.min((o.rows??4)-1,Math.max(0,Math.floor(p[1]/o.bh*(o.rows??4)))),Math.min((o.columns??3)-1,Math.max(0,Math.floor(p[0]/o.bw*(o.columns??3))))]as[number,number]:undefined;
      const value=await editTable(this.app,o,cell);if(value){const before=this.snapshot();Object.assign(o,value);this.changed(before);this.repaint();this.drawSidebar();}return;
    }
    if(o.locked||this.page.locked){new Notice(t("请先解锁对象或页面"));return;}if(canLabelShape(o)&&!o.group){this.editShapeLabel(o);return;}if(!['text','sticky','link'].includes(o.kind))return this.transform();
    this.selection=new Set([o.id]);this.textStyle={...this.textStyle,fontSize:o.fontSize??22,font:o.font??'sans-serif',bold:o.bold??false,italic:o.italic??false,align:o.align??'left',lineHeight:o.lineHeight??1.4};this.setTool('text');rememberAnchor(this.penButtons.get('text')??null);
    const page=this.page,initialStyle={...this.textStyle};
    this.inlineText(o,(text,height)=>{
      if(this.page!==page||!page.items.includes(o))return;
      const {pinned,...style}=this.textStyle;
      if(text===(o.text??'')&&height<=o.h&&(Object.keys(style) as (keyof typeof style)[]).every(key=>style[key]===initialStyle[key]))return;
      const before=this.snapshot();Object.assign(o,style,{text,h:Math.max(o.h,height),bh:Math.max(o.bh,height)});
      this.changed(before);this.repaint();this.drawSidebar();
    },highlight);
  }
  private inlineText(object:Item,commit:(text:string,height:number,handoff:boolean)=>void,highlight?:[number,number],shapeLabel?:ShapeLabelFrame){
    this.inlineEditor?.finish(true,true);const surface=this.surfaces.find(s=>s.page.id===this.page.id);if(!surface)return;
    const doc=this.contentEl.doc,win=this.contentEl.win;
    // This is a real text input, not a proxy for canvas ink. Native Scribble,
    // IME, selection, and undo remain owned by the system/host here.
    const labelClip=shapeLabel?doc.body.createDiv('pb-shape-label-clip'):undefined;
    const folded=object.kind==='sticky'&&stickyShape(object.stickyShape)==='fold';
    const foldFrame=folded?doc.body.createDiv('pb-fold-editor'):undefined;
    const foldClip=foldFrame?.createDiv('pb-fold-editor-clip');
    const textarea=(labelClip??foldClip??doc.body).createEl('textarea',{cls:shapeLabel?'pb-inline-text pb-inline-shape-label':'pb-inline-text',attr:{'aria-label':shapeLabel?t("形状文字"):object.kind==='sticky'?t("便签文字"):t("文本框文字"),placeholder:t("输入文字"),rows:'1'}});
    if(shapeLabel)textarea.maxLength=SHAPE_LABEL_LIMIT;
    textarea.value=shapeLabel?shapeLabelText(object):object.text??'';
    const position=()=>{
      const bounds=surface.sheet.getBoundingClientRect();
      if(shapeLabel){
        const f=reflectedLabelFrame(object,shapeLabel),angle=object.rotation*Math.PI/180;
        const w=f.w/object.bw*object.w,h=f.h/object.bh*object.h,
          rx=(f.x+f.w/2)/object.bw*object.w-object.w/2,ry=(f.y+f.h/2)/object.bh*object.h-object.h/2;
        const x=object.x+object.w/2+rx*Math.cos(angle)-ry*Math.sin(angle)-w/2,
          y=object.y+object.h/2+rx*Math.sin(angle)+ry*Math.cos(angle)-h/2;
        const stage=this.stage.getBoundingClientRect();
        const left=stage.left+this.stage.clientLeft,top=stage.top+this.stage.clientTop;
        labelClip?.setCssProps({left:`${left}px`,top:`${top}px`,width:`${this.stage.clientWidth}px`,height:`${this.stage.clientHeight}px`});
        textarea.setCssProps({left:`${bounds.left+x*this.zoom-left}px`,top:`${bounds.top+y*this.zoom-top}px`,width:`${w*this.zoom}px`,height:`${h*this.zoom}px`});
        return;
      }
      if(foldFrame){
        foldFrame.setCssProps({left:`${bounds.left+object.x*this.zoom}px`,top:`${bounds.top+object.y*this.zoom}px`});
        textarea.setCssProps({width:`${object.w*this.zoom}px`,minHeight:`${object.h*this.zoom}px`});
        return;
      }
      textarea.style.left=`${bounds.left+object.x*this.zoom}px`;textarea.style.top=`${bounds.top+object.y*this.zoom}px`;textarea.style.width=`${object.w*this.zoom}px`;textarea.style.minHeight=`${object.h*this.zoom}px`;
    };position();(foldFrame??textarea).style.transform=`rotate(${object.rotation}deg)`;
    textarea.style.backgroundColor=object.kind==='sticky'?object.backgroundColor??this.stickyColor:'transparent';
    if(object.kind==='sticky'){
      const shape=stickyShape(object.stickyShape),factor=this.zoom*Math.min(object.w/object.bw,object.h/object.bh),size=stickySize(shape,object.bw,object.bh)*factor;
      textarea.dataset.pbStickyShape=shape;textarea.setCssProps({'--pb-sticky-corner':size+'px'});
    }
    const resize=()=>{
      if(shapeLabel){position();return;}
      textarea.style.removeProperty('height');
      const w=object.w*this.zoom,h=Math.max(object.h*this.zoom,textarea.scrollHeight+2);
      textarea.setCssProps({height:`${h}px`});
      if(!foldFrame||!foldClip)return;
      const r=stickySize('fold',object.bw,object.bh)*this.zoom*Math.min(object.w/object.bw,object.h/object.bh);
      // A large -45° overflow window leaves only the x+y <= w+h-r half-plane.
      // The inverse rotation leaves the native textarea in its existing reading orientation.
      const side=2*(w+h)+4,u=side/2,v=side-(w+h-r)*Math.SQRT1_2;
      foldFrame.setCssProps({width:`${w}px`,height:`${h}px`});
      foldClip.setCssProps({left:`${-(u+v)*Math.SQRT1_2}px`,top:`${(u-v)*Math.SQRT1_2}px`,width:`${side}px`,height:`${side}px`});
      textarea.setCssProps({left:`${u}px`,top:`${v}px`});
    };
    const refresh=()=>{
      if(shapeLabel){textarea.setCssProps({fontSize:`${Math.max(8,Math.min(16,shapeLabel.h*.6))*this.zoom}px`,color:object.color});}
      else{textarea.style.fontFamily=this.textStyle.font;textarea.style.fontSize=`${this.textStyle.fontSize*this.zoom}px`;textarea.style.fontWeight=this.textStyle.bold?'bold':'normal';textarea.style.fontStyle=this.textStyle.italic?'italic':'normal';textarea.style.lineHeight=String(this.textStyle.lineHeight);textarea.style.textAlign=this.textStyle.align;textarea.style.color=object.kind==='sticky'?this.contrast(object.backgroundColor??this.stickyColor):this.color;}
      resize();
    };
    const events=new AbortController(),inputScope=new Scope();this.app.keymap.pushScope(inputScope);
    let finished=false,composing=false,committedText=textarea.value,lastCompositionEnd=-Infinity;
    const finish=(save:boolean,handoff=false)=>{
      if(finished)return;finished=true;
      if(doc.activeElement===textarea)textarea.blur(); // lets the host commit pending composition if it can
      const text=composing?committedText:textarea.value;
      const height=text===(object.text??'')?object.h:Math.max(object.h,(textarea.scrollHeight+2)/this.zoom);
      events.abort();this.app.keymap.popScope(inputScope);(labelClip??foldFrame??textarea).remove();this.inlineEditor=undefined;this.inlineEditingId=undefined;
      if(save)commit(text,height,handoff);this.repaint();
    };
    const scribble=object.kind==='text'?()=>{
      if(!this.scribbleProvider||finished||composing)return;
      const route=scribbleRoute(this.app,win,this.scribbleProvider);if(!route)return;
      const [from,to]=[textarea.selectionStart,textarea.selectionEnd],raw=textarea.value,page=this.page,book=this.book;
      const valid=()=>!finished&&!composing&&textarea.isConnected&&textarea.value===raw&&this.page===page&&this.book===book&&
        !page.locked&&!object.locked&&this.currentScribbleRoute(route)&&this.valid&&!this.closed;
      this.openScribblePad(route,()=>{const r=textarea.getBoundingClientRect();return {x:r.left,y:r.bottom};},{
        valid,apply:value=>{if(!valid())return false;textarea.value=raw.slice(0,from)+value+raw.slice(to);resize();finish(true,true);return true;}
      });
    }:undefined;
    this.inlineEditor={finish,refresh,scribble};this.inlineEditingId=object.id;refresh();this.repaint();
    textarea.addEventListener('input',e=>{if(!composing&&!('isComposing'in e&&e.isComposing))committedText=textarea.value;resize();},{signal:events.signal});
    doc.addEventListener('scroll',position,{capture:true,signal:events.signal});win.addEventListener('resize',position,{signal:events.signal});
    textarea.addEventListener('paste',e=>e.stopPropagation(),{signal:events.signal});
    textarea.addEventListener('compositionstart',()=>{committedText=textarea.value;composing=true;},{signal:events.signal});
    textarea.addEventListener('compositionend',e=>{composing=false;lastCompositionEnd=e.timeStamp;committedText=textarea.value;resize();},{signal:events.signal});
    for(const type of ['pointerdown','pointerup','click','dblclick'])textarea.addEventListener(type,e=>e.stopPropagation(),{signal:events.signal});
    textarea.addEventListener('keydown',e=>{
      e.stopPropagation();
      const cancel=e.key==='Escape',commit=(e.key==='Enter'||e.key.toLowerCase()==='s')&&(e.metaKey||e.ctrlKey);
      if(!cancel&&!commit)return;
      // WebKit may deliver compositionend before the confirming keydown.
      if(composing||e.isComposing||Math.abs(e.timeStamp-lastCompositionEnd)<5)return;
      e.preventDefault();finish(!cancel);if(commit)this.autosave();
    },{signal:events.signal});
    const inOwnCanvas=(target:HTMLElement)=>this.root.contains(target)&&Boolean(target.closest('.pb-stage canvas,.pb-zoom-pane'));
    const inToolContext=(target:HTMLElement)=>Boolean(target.closest('.pb-tool-context,.pb-popover'));
    doc.addEventListener('pointerdown',e=>{
      const target=e.target;if(!target||!('instanceOf' in target)||!(target as Node).instanceOf(HTMLElement))return;
      const el=target as HTMLElement;if(textarea.contains(el)||inOwnCanvas(el)||inToolContext(el))return;
      finish(true,true);
    },{capture:true,signal:events.signal});
    doc.addEventListener('focusin',e=>{
      const target=e.target;if(!target||!('instanceOf' in target)||!(target as Node).instanceOf(HTMLElement))return;
      const el=target as HTMLElement;if(el===textarea||el===this.root||inOwnCanvas(el)||inToolContext(el))return;
      finish(true,true);
    },{signal:events.signal});
    textarea.focus({preventScroll:true});
    const [begin,end]=highlight??[textarea.value.length,textarea.value.length];
    if(begin>=0&&end>=begin&&end<=textarea.value.length)textarea.setSelectionRange(begin,end);
    else textarea.setSelectionRange(textarea.value.length,textarea.value.length);
    // At most one repair after host leaf activation, never steal focus from
    // another field, tab, or window and never interfere with active IME.
    win.requestAnimationFrame(()=>{if(!finished&&!composing&&textarea.isConnected&&doc.hasFocus()&&doc.activeElement===this.root)textarea.focus({preventScroll:true});});
  }
  private canCorrectPhoto(o:Item){
    const photo=o.resource&&this.book.resources[o.resource];
    return Boolean(o.kind==='image'&&!this.page.locked&&!o.locked&&!o.pdfNative&&!o.pdfMarkup&&photo&&photo.type==='image'&&['image/jpeg','image/png'].includes(photo.mime));
  }
  private correctPhoto(o:Item){
    if(!this.canCorrectPhoto(o)||!o.resource)return;
    const page=this.page,book=this.book,key=o.resource,resource=book.resources[key],revision=this.selectionImageRevision;
    const crop=checkedCrop(o.crop),state=JSON.stringify(o);
    const current=()=>!this.closed&&!this.gesture&&this.book===book&&this.page===page&&this.selection.size===1&&this.selection.has(o.id)&&page.items.includes(o)&&this.selectionImageRevision===revision&&book.resources[key]===resource&&this.canCorrectPhoto(o)&&JSON.stringify(o)===state;
    new PhotoPerspectiveDialog(this.app,crop,current,async signal=>{
      signal.throwIfAborted();
      const range=this.store?.source(key);
      let bytes:Uint8Array;
      if(range){
        if(range.size>MAX_PHOTO_BYTES)throw Error(t("原图片超过 12 MiB，请先缩小照片。"));
        bytes=await range.read(0,range.size);
      }else{
        if((resource.size??0)>MAX_PHOTO_BYTES)throw Error(t("原图片超过 12 MiB，请先缩小照片。"));
        const raw=resource.data;if(raw.length>Math.ceil(MAX_PHOTO_BYTES/3)*4)throw Error(t("原图片超过 12 MiB，请先缩小照片。"));
        bytes=decode(raw);
      }
      signal.throwIfAborted();
      photoDimensions(bytes,resource.mime);
      return new Blob([new Uint8Array(bytes)],{type:resource.mime});
    },({bytes,width,height})=>{
      if(!current())return false;
      const frame=replacementPhotoFrame(o,width,height),before=this.snapshot(),id=uid();
      book.resources[id]={type:'image',name:resource.name.replace(/\.[^.]+$/,'')+'-校正.png',mime:'image/png',size:bytes.byteLength,data:encode(new Uint8Array(bytes))};
      Object.assign(o,frame,{resource:id});delete o.crop;
      this.changed(before);this.repaint();this.drawSidebar();
      return true;
    }).open();
  }
  private async cropImage(o:Item){const v=await form(this.app,t("裁剪图片（百分比）"),[{key:'x',name:t("左边起点 %"),value:String((o.crop?.x??0)*100),type:'number'},{key:'y',name:t("上边起点 %"),value:String((o.crop?.y??0)*100),type:'number'},{key:'w',name:t("保留宽度 %"),value:String((o.crop?.w??1)*100),type:'number'},{key:'h',name:t("保留高度 %"),value:String((o.crop?.h??1)*100),type:'number'}]);if(!v)return;const x=Number(v.x)/100,y=Number(v.y)/100,w=Number(v.w)/100,h=Number(v.h)/100;if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<=0||h<=0||x+w>1||y+h>1){new Notice(t("裁剪区域必须在图片范围内"));return;}const before=this.snapshot();o.crop={x,y,w,h};this.changed(before);this.repaint();}
  private async openLink(target:string){
    if(target.startsWith('obsidian://')){this.contentEl.win.open(target);return;}if(target.startsWith('#')){this.goToId(target.slice(1));return;}
    if(/^https?:\/\//.test(target)){this.contentEl.win.open(target,'_blank','noopener');return;}
    await this.app.workspace.openLinkText(target,this.file?.path??'',false);
  }
  canShortcut(action:ShortcutAction,target:Element|null=this.contentEl.doc.activeElement){
    if(!this.valid||this.closed||this.inlineEditor||target?.closest('input,textarea,select,[contenteditable]:not([contenteditable=false]),.modal,.pb-popover'))return false;
    if(this.page.locked&&EDIT_ACTIONS.has(action))return false;
    if(SELECTION_ACTIONS.has(action)&&!this.selection.size)return false;
    if(action==='paste'&&!this.clipboard)return false;
    return true;
  }
  private key(e:KeyboardEvent){
    if(e.defaultPrevented||e.isComposing||this.contentEl.doc.activeElement?.closest('.pb-local-audio')||this.contentEl.doc.activeElement?.closest('.pb-ruler-handle,.pb-ruler-body')&&e.key.startsWith('Arrow'))return false;
    const action=shortcutAction(e),target=e.target&&'instanceOf' in e.target&&(e.target as Node).instanceOf(Element)?e.target as Element:null;
    if(!action||!this.canShortcut(action,target))return false;
    if(ZOOM_ACTIONS.has(action)&&!this.contentEl.contains(target??this.contentEl.doc.activeElement))return false;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat||['left','right','up','down','zoom-in','zoom-out','thinner','thicker','next-page','previous-page'].includes(action))void this.run(()=>this.executeShortcut(action,e.shiftKey));
    return true;
  }
  async executeShortcut(action:ShortcutAction,shift=false,target:Element|null=this.contentEl.doc.activeElement){
    if(!this.canShortcut(action,target)||this.pageZoomLocked&&ZOOM_ACTIONS.has(action))return;
    if(action==='deselect'){this.connectorStart=undefined;this.quickTarget=undefined;this.quickControls?.remove();this.quickControls=undefined;this.bendEdit=undefined;this.contourEdit=undefined;this.cancelPolygon();void this.run(()=>this.finishGesture(false));this.selection.clear();this.repaint();this.updateSelectionBar();return;}
    await this.finishGesture(true);
    if(action==='delete'&&this.bendEdit?.index!==undefined){const o=this.selectedConnector();if(o?.id===this.bendEdit.id){this.removeConnectorBend(o);return;}}
    if(!this.valid||this.closed||this.page.locked&&EDIT_ACTIONS.has(action))return;
    const tools:Partial<Record<ShortcutAction,Tool>>={pen:'pen',eraser:'eraser',lasso:'lasso',hand:'hand',text:'text',shape:'shape',sticky:'sticky',link:'link',table:'table',laser:'laser',tape:'tape'};
    const tool=tools[action];if(tool){this.setTool(tool);return;}
    const objects=this.page.items.filter(o=>this.selection.has(o.id)),editable=editableSelection(this.page.items,this.selection);
    const mutate=(fn:()=>void)=>{const before=this.snapshot();fn();this.changed(before);this.repaint();this.drawSidebar();};
    switch(action){
      case 'select-all':this.cancelPolygon();this.setTool('lasso');this.selection=lassoSelectAll(this.page.items,this.plugin.settings.lassoFilters);this.repaint();this.updateSelectionBar();break;
      case 'undo':await this.undo();break;case 'redo':await this.redo();break;case 'save':await this.flush();break;
      case 'copy':this.copySelection();break;
      case 'cut':if(editable.length){this.copySelection(editable,false);mutate(()=>{this.page.items=this.page.items.filter(o=>!editable.includes(o));this.selection.clear();});}break;
      case 'delete':if(editable.length)mutate(()=>{this.page.items=this.page.items.filter(o=>!editable.includes(o));this.selection.clear();});break;
      case 'paste':this.pasteSelection();break;
      case 'duplicate':if(objects.length){const previous=this.clipboard;try{this.copySelection(objects,false);this.pasteSelection();}finally{this.clipboard=previous;}}break;
      case 'lock':if(objects.length)mutate(()=>{const locked=!objects.every(o=>o.locked);objects.forEach(o=>o.locked=locked);});break;
      case 'group':if(editable.length>1)mutate(()=>{const group=uid();editable.forEach(o=>o.group=group);});break;
      case 'ungroup':if(editable.some(o=>o.group))mutate(()=>editable.forEach(o=>delete o.group));break;
      case 'front':case 'back':if(editable.length)mutate(()=>{const rest=this.page.items.filter(o=>!editable.includes(o));this.page.items=action==='front'?[...rest,...editable]:[...editable,...rest];});break;
      case 'raise':case 'lower':if(editable.length)mutate(()=>{const items=this.page.items,selected=new Set(editable);if(action==='raise'){for(let i=items.length-2;i>=0;i--)if(selected.has(items[i])&&!selected.has(items[i+1]))[items[i],items[i+1]]=[items[i+1],items[i]];}else for(let i=1;i<items.length;i++)if(selected.has(items[i])&&!selected.has(items[i-1]))[items[i],items[i-1]]=[items[i-1],items[i]];});break;
      case 'left':case 'right':case 'up':case 'down':if(editable.length)mutate(()=>{const step=shift?10:1;for(const o of editable){o.x+=action==='left'?-step:action==='right'?step:0;o.y+=action==='up'?-step:action==='down'?step:0;}});break;
      case 'edit':if(editable.length===1)await this.editItem(editable[0]);break;case 'transform':await this.transform();break;
      case 'previous-page':this.navigate(-1);break;case 'next-page':this.navigate(1);break;case 'first-page':this.goTo(0);break;case 'last-page':this.goTo(this.book.pages.length-1);break;
      case 'zoom-in':this.setZoom(this.zoom*1.2);break;case 'zoom-out':this.setZoom(this.zoom/1.2);break;case 'zoom-reset':this.setZoom(1);break;case 'fit':this.fit();break;
      case 'thinner':case 'thicker':{const delta=action==='thinner'?-1:1;if(this.tool==='eraser')this.eraserSize=Math.max(2,Math.min(70,this.eraserSize+delta));else this.width=Math.max(.5,Math.min(20,this.width+delta*.5));this.drawContext();break;}
      case 'search':this.root.removeClass('pb-sidebar-hidden');this.root.removeClass('pb-immersive');this.sidebarTab='pages';this.sidebarSearchOpen=true;this.drawSidebar();this.drawToolbar();this.sidebar.querySelector('input')?.focus();break;
      case 'sidebar':this.root.toggleClass('pb-sidebar-hidden',!this.root.hasClass('pb-sidebar-hidden'));this.drawSidebar();this.drawToolbar();break;
      case 'immersive':this.root.toggleClass('pb-immersive',!this.root.hasClass('pb-immersive'));this.drawSidebar();this.drawToolbar();break;
      case 'reading':this.inlineEditor?.finish(true,true);this.reading=!this.reading;this.drawPages();this.drawToolbar();break;
      case 'new-page':this.addPage();break;case 'export-pdf':await this.exportDialog();break;case 'page-link':await this.copyLink();break;
    }
  }
  private async pasteEvent(e:ClipboardEvent){if(this.page.locked||(e.target as HTMLElement).closest('input,textarea,[contenteditable]:not([contenteditable=false])'))return;const image=Array.from(e.clipboardData?.items??[]).find(i=>i.type.startsWith('image/'))?.getAsFile();if(image){e.preventDefault();await this.run(()=>this.importFile(image));return;}const text=e.clipboardData?.getData('text/plain');if(text&&!this.clipboard){e.preventDefault();const before=this.snapshot();this.page.items.push({...item('text',60,60,400,240,this.color),text,fontSize:22});this.changed(before);this.repaint();}}
  private addPage(target=this.page){const reading=this.page,before=this.snapshot();const p=newPage(target.paper);p.width=target.width;p.height=target.height;p.color=target.color;p.spacing=target.spacing;this.book.pages.splice(this.book.pages.indexOf(target)+1,0,p);this.index=this.book.pages.indexOf(target===reading?p:reading);if(reading===target)this.selection.clear();this.changed(before);this.render();}
  private pageMenu(e?:MouseEvent,target=this.page){
    const menu=this.motionMenu();menu.setUseNativeMenu(false);const book=this.book;
    const add=(title:string,fn:()=>void|Promise<void>,warning=false)=>menu.addItem(i=>i.setTitle(this.menuCaption(title)).setIcon(`pb-${actionIcon(title)}`).setWarning(warning).onClick(()=>void this.run(async()=>{if(this.book===book&&book.pages.includes(target))await fn();})));
    add('页面设置、标题与标签',()=>this.pageProperties(target));add(target.bookmark?'取消书签':'添加书签',()=>{const before=this.snapshot();target.bookmark=!target.bookmark;this.changed(before);this.drawSidebar();});
    menu.addSeparator();add('复制页面',()=>this.copyPage(target));
    add('插入空白页面',()=>this.addPage(target));add('移动至页码…',()=>this.movePage(target));add('复制到其他笔记本…',()=>this.transferPage(false,target));add('移动到其他笔记本…',()=>this.transferPage(true,target));
    add('页面录音…',()=>{if(this.page!==target)this.goTo(book.pages.indexOf(target));this.openPageAudio();});
    add('复制页面链接',()=>this.copyLink(target));add('保存仅纸张模板（不含笔迹）',()=>this.saveTemplate(true,target));add('保存完整页面模板（含笔迹和背景）',()=>this.saveTemplate(false,target));add('更换图片背景',()=>this.importImageBackground(target));
    if(target.background)add('移除背景（可撤销）',()=>{const before=this.snapshot();delete target.background;this.changed(before);this.drawPages();this.drawSidebar();});
    if(target.background&&this.book.resources[target.background.resource]?.type==='pdf')add('裁切 PDF 页面…',()=>this.cropPdfPage(target));
    menu.addSeparator();add('清空页面内容…',()=>this.clearPage(target),true);add('删除页面…',()=>this.deletePage(target),true);if(e)menu.showAtMouseEvent(e);else this.showMenu(menu);
  }
  private moreMenu(){const anchor=toolAnchor()??this.toolbarRight;popover(anchor,(panel,close)=>{panel.addClass('pb-more-panel');panelHeader(panel,t("更多"),close);const g=section(panel),pageRow=g.createDiv('pb-page-summary');pageRow.createEl('strong',{text:t("页面 {0}",this.index+1)});const thumb=pageRow.createEl('canvas');thumb.width=36;thumb.height=48;const ctx=thumb.getContext('2d')!;ctx.scale(36/this.page.width,48/this.page.height);this.renderer.paper(ctx,this.page);
    const act=(fn:()=>void|Promise<void>)=>()=>{close();void this.run(fn);};
    row(g,this.page.bookmark?t("取消收藏"):t("添加到收藏夹"),()=>{const before=this.snapshot();this.page.bookmark=!this.page.bookmark;this.changed(before);this.drawSidebar();close();},'','bookmark');
    row(g,t("拷贝页面"),act(()=>this.copyPage()),'','copy');row(g,t("旋转页面"),act(()=>this.rotatePage()),'','rotate');row(g,t("将页面添加到大纲"),act(async()=>{const v=await form(this.app,t("大纲标题"),[{key:'title',name:t("标题"),value:this.page.outline??this.page.title}]);if(v){const before=this.snapshot();this.page.outline=v.title;this.changed(before);this.drawSidebar();}}),'','file');
    row(g,t("页面录音…"),act(()=>this.openPageAudio()),'','microphone');
    row(g,t("本地纸张图库…"),act(()=>this.openCustomPapers()),'','palette');
    submenuRow(g,t("更改模板"),()=>templatePicker(anchor,this.page,draft=>{const before=this.snapshot();this.page.paper=draft.paper;this.page.color=draft.color;this.page.width=draft.width;this.page.height=draft.height;this.changed(before);this.render();}),'','palette');row(g,t("前往页面"),act(()=>this.contents()),`1–${this.book.pages.length}`,'next');
    const remove=section(panel,t("清空页面或删除页面"));submenuRow(remove,t("删除特定项目"),act(()=>this.removeItems(anchor)),'','delete');row(remove,t("清除页面"),act(()=>this.clearPage()),'','eraser',true);row(remove,t("删除当前页"),act(()=>this.deletePage()),'','delete',true);
    const settings=section(panel,t("设置"));
    const withIcon=(setting:Setting,name:IconName)=>{
      const select=setting.controlEl?.querySelector('select');
      if(select){
        select.setAttribute('aria-label',setting.nameEl.textContent??'');
        const wrap=setting.controlEl.createDiv('pb-more-select');
        wrap.appendChild(select);dropdownIcon(wrap);
      }
      setting.nameEl.addClass('pb-setting-with-icon');setting.nameEl.prepend(icon(setting.nameEl,name));
    };
    row(settings,t("自定书写工具栏"),act(()=>new WritingToolbarDialog(this.app,this.plugin.settings.writingToolbar,value=>this.applyWritingToolbar(value)).open()),'','settings');
    row(settings,this.pageZoomLocked?t("解锁页面缩放"):t("锁定页面缩放"),act(()=>this.setPageZoomLocked(!this.pageZoomLocked)),'',this.pageZoomLocked?'unlock':'lock');
    row(settings,this.page.locked?t("解锁页面"):t("锁定页面"),()=>{const before=this.snapshot();this.page.locked=!this.page.locked;this.changed(before);this.drawSidebar();this.drawPages();close();},'',this.page.locked?'unlock':'lock');withIcon(toggle(settings,t("显示已解决的便签"),this.plugin.settings.showResolved,v=>{this.plugin.settings.showResolved=v;void this.plugin.saveSettings();this.repaint();}),'sticky');
    withIcon(new Setting(settings).setName(t("滚动方向")).addDropdown(d=>d.addOptions({vertical:t("垂直"),horizontal:t("水平")}).setValue(this.plugin.settings.scrollDirection).onChange(v=>{this.plugin.settings.scrollDirection=v as 'vertical'|'horizontal';void this.plugin.saveSettings();this.layout='continuous';this.drawPages();this.drawFooter();})),'move');withIcon(new Setting(settings).setName(t("边栏")).addDropdown(d=>d.addOptions({left:t("左边"),right:t("右边")}).setValue(this.plugin.settings.leftHanded?'right':'left').onChange(v=>{this.plugin.settings.leftHanded=v==='right';this.root.toggleClass('pb-left',v==='right');void this.plugin.saveSettings();})),'sidebar');submenuRow(settings,t("触控笔和防误触"),()=>this.inputPanel(anchor),'','pen');
    const extra=section(panel,t("笔记本"));if(this.clipboard)row(extra,t("粘贴已复制对象"),act(()=>this.pasteSelection()),'','paste');row(extra,t("笔记本属性"),act(()=>this.bookProperties()),'','notebook');row(extra,t("页面设置"),act(()=>this.pageProperties()),'','settings');submenuRow(extra,t("导入 PDF、图片或模板"),act(()=>this.importMenu()),'','import');submenuRow(extra,t("更多页面操作"),act(()=>this.pageMenu()),'','more');row(extra,t("将文本笔记插入页面"),act(()=>this.insertMarkdown()),'','text');row(extra,t("保存 Markdown 索引"),act(()=>this.exportIndex()),'','file');
  });}
  private copyPage(target=this.page){const reading=this.page,before=this.snapshot(),[p]=copyPages([target],this.book,this.book);this.book.pages.splice(this.book.pages.indexOf(target)+1,0,p);this.index=this.book.pages.indexOf(target===reading?p:reading);this.changed(before);this.render();}
  private rotatePage(){if(this.page.locked)return;const before=this.snapshot(),p=this.page,oldHeight=p.height;rotateCrop(p);for(const o of p.items){const x=o.x+o.w/2,y=o.y+o.h/2;o.x=oldHeight-y-o.w/2;o.y=x-o.h/2;o.rotation=(o.rotation+90)%360;}[p.width,p.height]=[p.height,p.width];p.backgroundRotation=((p.backgroundRotation??0)+90)%360;this.changed(before);this.render();}
  private async cropPdfPage(p=this.page){
    if(p.locked){new Notice(t("请先解锁页面"));return;}
    const value=await form(this.app,t("裁切 PDF 页面"),[{key:'left',name:t("左侧裁去（px）"),value:'0',type:'number'},{key:'top',name:t("上方裁去（px）"),value:'0',type:'number'},{key:'right',name:t("右侧裁去（px）"),value:'0',type:'number'},{key:'bottom',name:t("下方裁去（px）"),value:'0',type:'number'}]);if(!value)return;
    const left=Number(value.left),top=Number(value.top),right=Number(value.right),bottom=Number(value.bottom);if(right<0||bottom<0)throw new Error(t("裁切边距不能为负数"));const before=this.snapshot();cropPage(p,left,top,p.width-left-right,p.height-top-bottom);this.selection.clear();this.changed(before);this.render();
  }
  private removeItems(anchor:HTMLElement){popover(anchor,(panel,close)=>{panelHeader(panel,t("删除特定项目"),close);const kinds=new Set<Item['kind']>();const g=section(panel);for(const[kind,name]of[['stroke',t("笔迹")],['text',t("文本")],['shape',t("图形")],['image',t("图片")],['sticky',t("便签")],['tape',t("胶带")],['link',t("链接")],['table',t("表格")]]as[Item['kind'],string][])toggle(g,name,false,v=>v?kinds.add(kind):kinds.delete(kind));new Setting(panel).addButton(b=>b.setButtonText(t("删除选定类型")).setClass('mod-warning').onClick(async()=>{close();if(!kinds.size||this.page.locked||!await confirmAction(this.app,t("删除特定项目"),t("删除选定类型的未锁定对象？可撤销。"),t("删除")))return;const before=this.snapshot();this.page.items=this.page.items.filter(o=>o.locked||!kinds.has(o.kind));this.changed(before);this.repaint();this.drawSidebar();}));});}
  private inputPanel(anchor:HTMLElement){popover(anchor,(panel,close)=>{panelHeader(panel,t("触控笔和防误触"),close);const g=section(panel);toggle(g,t("启用 S Pen"),this.plugin.settings.penEnabled,v=>{this.plugin.settings.penEnabled=v;void this.plugin.saveSettings();});toggle(g,t("允许手指书写"),this.fingerInk,v=>{this.fingerInk=v;this.plugin.settings.fingerInk=v;void this.plugin.saveSettings();});toggle(g,t("左手布局"),this.plugin.settings.leftHanded,v=>{this.plugin.settings.leftHanded=v;this.root.toggleClass('pb-left',v);void this.plugin.saveSettings();});panel.createEl('p',{cls:'pb-panel-note',text:t("关闭手指书写时，手指负责平移和双指缩放。笔输入后短时间内忽略触摸，以减少掌心误触。")});});}
  private async bookProperties(){const v=await form(this.app,t("笔记本属性"),[{key:'title',name:t("标题"),value:this.book.title},{key:'tags',name:t("标签（逗号分隔）"),value:this.book.tags.join(', ')},{key:'cover',name:t("封面颜色"),value:this.book.cover,type:'color'}]);if(!v)return;const before=this.snapshot();this.book.title=v.title.trim()||this.book.title;this.book.tags=v.tags.split(/[,，]/).map(s=>s.trim()).filter(Boolean);this.book.cover=v.cover;this.changed(before);this.drawToolbar();}
  private async pageProperties(p=this.page){
    const v=await form(this.app,t("页面设置"),[{key:'title',name:t("标题"),value:p.title},{key:'tags',name:t("标签（逗号分隔）"),value:p.tags.join(', ')},{key:'paper',name:t("纸张"),value:p.paper,options:Object.fromEntries(Object.entries(PAPERS).map(([key,label])=>[key,t(label)]))},{key:'color',name:t("纸张颜色"),value:p.color,type:'color'},{key:'width',name:t("宽度"),value:String(p.width),type:'number'},{key:'height',name:t("高度"),value:String(p.height),type:'number'},{key:'spacing',name:t("格线间距"),value:String(p.spacing),type:'number'},{key:'apply',name:t("应用纸张样式"),value:'page',options:{page:t("仅当前页"),all:t("所有非 PDF 页面")}}]);if(!v)return;
    const w=Number(v.width),h=Number(v.height);if(![w,h].every(n=>Number.isFinite(n)&&n>=100&&n<=4000)){new Notice(t("页面宽高应在 100 至 4000 之间"));return;}
    const before=this.snapshot();p.title=v.title;p.tags=v.tags.split(/[,，]/).map(s=>s.trim()).filter(Boolean);
    const targets=v.apply==='all'?this.book.pages.filter(p=>!p.background):[p];for(const target of targets){for(const link of target.pdfLinks??[]){link.x*=w/target.width;link.w*=w/target.width;link.y*=h/target.height;link.h*=h/target.height;}target.paper=v.paper as Paper;target.color=v.color;target.width=w;target.height=h;target.spacing=Math.max(8,Math.min(200,Number(v.spacing)||28));}this.changed(before);this.render();
  }
  private async contents(){const options:Record<string,string>={};this.book.pages.forEach((p,i)=>{options[p.id]=`${p.bookmark?t("书签 · "):''}${i+1}. ${p.title||t("未命名页面")}`;p.pdfBookmarks?.forEach((b,j)=>options[`${p.id}#${j}`]=t("{0}{1} · 第 {2} 页",'　'.repeat(Math.min(b.level,8)),b.title,i+1));});const v=await form(this.app,t("目录与书签"),[{key:'page',name:t("跳转页面"),value:this.page.id,options}]);if(v)this.goToId(v.page.split('#')[0]);}
  private async movePage(target=this.page){const v=await form(this.app,t("移动页面"),[{key:'position',name:t("目标页码（1–{0}）",this.book.pages.length),value:String(this.book.pages.indexOf(target)+1),type:'number'}]);if(!v||!this.book.pages.includes(target))return;const to=Math.max(0,Math.min(this.book.pages.length-1,Number(v.position)-1));if(!Number.isInteger(to))return;const reading=this.page,before=this.snapshot();const[p]=this.book.pages.splice(this.book.pages.indexOf(target),1);this.book.pages.splice(to,0,p);this.index=this.book.pages.indexOf(reading);this.changed(before);this.render();}
  private async clearPage(target=this.page){if(target.locked||!await confirmAction(this.app,t("清空第 {0} 页（可撤销）",this.book.pages.indexOf(target)+1),t("移除此页的所有未锁定笔迹和对象？"),t("清空")))return;if(!this.book.pages.includes(target))return;const before=this.snapshot();target.items=target.items.filter(o=>o.locked);if(target===this.page)this.selection.clear();this.changed(before);this.repaint();this.drawSidebar();}
  private async deletePage(target=this.page){if(!await confirmAction(this.app,t("删除第 {0} 页（可撤销）",this.book.pages.indexOf(target)+1),t("确认删除此页及其笔迹？"),t("删除")))return;if(!this.book.pages.includes(target))return;const reading=this.page,before=this.snapshot();this.book.pages.splice(this.book.pages.indexOf(target),1);if(!this.book.pages.length)this.book.pages.push(newPage(this.plugin.settings.paper));this.index=reading===target?Math.min(this.index,this.book.pages.length-1):this.book.pages.indexOf(reading);if(reading===target)this.selection.clear();this.changed(before);this.render();}
  async copyLink(target=this.page){if(!this.file)return;const link=`obsidian://penbook?vault=${encodeURIComponent(this.app.vault.getName())}&file=${encodeURIComponent(this.file.path)}&page=${target.id}`;await this.contentEl.win.navigator.clipboard.writeText(`[${this.book.title} · ${target.title||t('第 {0} 页',this.book.pages.indexOf(target)+1)}](${link})`);new Notice(t("页面链接已复制"));}
  private async transferObjects(){
    const page=this.page,book=this.book,selected=this.selection;
    if(!selected.size)return;
    const options:Record<string,string>={};
    book.pages.forEach((p,i)=>{if(p!==page&&!p.locked)options[p.id]=`${i+1}. ${p.title||t("未命名页面")}`;});
    if(!Object.keys(options).length){new Notice(t("没有可写入的目标页面"));return;}
    const canMove=!page.locked&&editableSelection(page.items,selected).length>0;
    const actions:Record<string,string>=canMove?{copy:t("复制"),move:t("移动")}:{copy:t("复制")};
    const v=await form(this.app,t("选区转移"),[{key:'page',name:t("目标页面"),value:Object.keys(options)[0],options},{key:'mode',name:t("操作"),value:'copy',options:actions}]);
    if(!v||this.page!==page||this.book!==book)return;
    const target=book.pages.find(p=>p.id===v.page);
    if(!target||target===page||target.locked||v.mode==='move'&&page.locked)return;
    const objects=v.mode==='move'?editableSelection(page.items,selected):page.items.filter(o=>selected.has(o.id));
    if(!objects.length)return;
    const before=this.snapshot(),copies=clone(objects),copyGroups=new Map<string,string>(),ids=new Map(objects.map(o=>[o.id,uid()]));
    for(const o of copies){
      remapConnector(o,ids);o.id=ids.get(o.id)!;
      if(o.group){const group=copyGroups.get(o.group)??uid();copyGroups.set(o.group,group);o.group=group;}
    }
    target.items.push(...copies);
    if(v.mode==='move'){const moving=new Set(objects);page.items=page.items.filter(o=>!moving.has(o));}
    this.selection.clear();this.changed(before);this.repaint();this.drawSidebar();
  }
  private pageUrl(path:string,id:string){return `obsidian://penbook?vault=${encodeURIComponent(this.app.vault.getName())}&file=${encodeURIComponent(path)}&page=${id}`;}
  private async transferPage(move:boolean,page=this.page){const book=this.book,sourcePath=this.file?.path??'',destination=await pickFile(this.app,f=>f.extension==='penbook'&&f.path!==sourcePath,t("选择目标笔记本"));if(!destination||this.book!==book||!book.pages.includes(page))return;let copiedId='';
    if(await kind(this.app,destination)==='v2'){const store=await documentBackend(this.app).openDoc(full(this.app,destination.path));try{const [p]=copyPages([page],book,store.book,id=>this.pageUrl(sourcePath,id));copiedId=p.id;store.book.pages.push(p);store.book.modified=new Date().toISOString();await store.save(store.capture())}finally{await store.close()}}
    else {if(destination.stat.size>48*1024*1024)throw Error(t("目标笔记本仍是较大的旧格式。请先在桌面端从文件列表打开它。"));await this.app.vault.process(destination,data=>{const target=parseBook(data),[copied]=copyPages([page],book,target,id=>this.pageUrl(sourcePath,id));copiedId=copied.id;target.pages.push(copied);target.modified=new Date().toISOString();return JSON.stringify(target);});}
    if(move&&this.book===book){const reading=this.page,before=this.snapshot();book.pages.splice(book.pages.indexOf(page),1);for(const p of book.pages)for(const link of p.pdfLinks??[])if(link.page===page.id){link.url=this.pageUrl(destination.path,copiedId);delete link.page;}if(!book.pages.length)book.pages.push(newPage());this.index=reading===page?Math.min(this.index,book.pages.length-1):book.pages.indexOf(reading);this.changed(before);this.render();}new Notice(move?t("页面已移动"):t("页面已复制"));
  }
  private importMenu(){const menu=this.motionMenu();menu.setUseNativeMenu(false);const add=(title:string,fn:()=>void|Promise<void>)=>menu.addItem(i=>i.setTitle(this.menuCaption(title)).setIcon(`pb-${actionIcon(title)}`).onClick(()=>void this.run(fn)));
    add('导入 PDF 为 Penbook',()=>this.plugin.fromPdf());
    add('库中的 PDF 或图片',async()=>{const f=await pickFile(this.app,f=>['pdf','png','jpg','jpeg','webp','gif'].includes(f.extension),t("选择 PDF 或图片"));if(f)await this.importVaultFile(f);});
    add('设备上的 PDF 或图片',async()=>{const f=await localFile('.pdf,image/png,image/jpeg,image/webp,image/gif');if(f)await this.importFile(f);});
    add('本地纸张图库…',()=>this.openCustomPapers());
    add('从另一个 Penbook 合并页面',()=>this.mergeNotebook());add('从模板文件添加页面',()=>this.loadTemplate());add('图片作为纸张背景',()=>this.importImageBackground());
    this.showMenu(menu);
  }
  async importVaultFile(file:TFile,replaceEmpty=false){if(file.extension==='pdf'&&this.store){const src=await documentBackend(this.app).fileSource(full(this.app,file.path));return this.importStream(src,file.name,replaceEmpty)}if(file.stat.size>32*1024*1024)throw Error(t("大文件请先使用桌面 V2 笔记本"));const book=this.book,bytes=new Uint8Array(await this.app.vault.readBinary(file));if(this.closed||this.book!==book)throw new Error(t("笔记本已切换，导入已取消"));await this.importBytes(bytes,file.name,file.extension==='pdf'?'application/pdf':file.extension==='jpg'||file.extension==='jpeg'?'image/jpeg':`image/${file.extension}`,replaceEmpty);}
  private async importFile(file:File){if(this.store&&(file.type==='application/pdf'||/\.pdf$/i.test(file.name)))return this.importStream(documentBackend(this.app).blobSource(file),file.name,false);if(file.size>32*1024*1024)throw Error(t("大文件请先使用桌面 V2 笔记本"));const book=this.book,bytes=new Uint8Array(await file.arrayBuffer());if(this.closed||this.book!==book)throw new Error(t("笔记本已切换，导入已取消"));await this.importBytes(bytes,file.name,file.type||(/\.pdf$/i.test(file.name)?'application/pdf':'image/png'));}
  private async importBytes(bytes:Uint8Array,name:string,mime:string,replaceEmpty=false){
    const isPdf=mime==='application/pdf'||/\.pdf$/i.test(name);if(!isPdf&&!mime.startsWith('image/'))throw new Error(t("仅支持 PDF 和图片"));
    await this.importResource({type:isPdf?'pdf':'image',name,mime:isPdf?'application/pdf':mime,data:encode(bytes),size:bytes.length},replaceEmpty);
  }
  private async importStream(src:ByteSource,name:string,replace:boolean){const r:Resource={type:'pdf',mime:'application/pdf',name,size:src.size,data:''};this.store!.attach(r,src);this.sources.push(src);await this.importResource(r,replace);await this.flush()}
  private async importResource(resource:Resource,replaceEmpty=false){
    const key=uid(),book=this.book,before=this.snapshot(),isPdf=resource.type==='pdf';book.resources[key]=resource;
    try{
      if(isPdf){new Notice(t("正在导入 PDF…"));const pages=await this.pdfs.importDocument(key,book,pdf=>importPdfPages(pdf,key,resource.name,book));if(this.closed||this.book!==book)throw new Error(t("笔记本已切换，导入已取消"));if(replaceEmpty&&book.pages.length===1&&!this.page.items.length&&!this.page.background){book.pages=pages;this.index=0;}else{book.pages.splice(this.index+1,0,...pages);this.index++;}
      }else{const img=await this.renderer.image(key,this.book);const w=Math.min(img.width,this.page.width*.75),h=w*img.height/img.width;this.page.items.push({...item('image',40,40,w,h,this.color),resource:key});}
      this.changed(before);this.render();
    }catch(error){delete book.resources[key];throw error;}
  }
  private async importImageBackground(target=this.page){const f=await localFile('image/png,image/jpeg,image/webp');if(!f||!this.book.pages.includes(target))return;if(Platform.isAndroidApp&&f.size>MAX_PHOTO_BYTES)throw Error(t('原图片超过 12 MiB，请先缩小照片。'));const bytes=new Uint8Array(await f.arrayBuffer()),key=uid(),before=this.snapshot();this.book.resources[key]={type:'image',name:f.name,mime:f.type,data:encode(bytes)};await this.renderer.image(key,this.book);if(!this.book.pages.includes(target))return;target.background={resource:key};this.changed(before);this.drawPages();this.drawSidebar();}
  private async mergeNotebook(){const target=this.book,file=await pickFile(this.app,f=>f.extension==='penbook'&&f.path!==this.file?.path,t("选择要合并的笔记本"));if(!file)return;await readNotebook(this.app,file,async book=>{if(this.book!==target)return;const before=this.snapshot(),pages=copyPages(book.pages,book,target,id=>this.pageUrl(file.path,id));target.pages.splice(this.index+1,0,...pages);this.index++;this.changed(before);await this.flush();this.render()});}
  private async saveTemplate(paperOnly:boolean,page=this.page){
    const source=this.book,destination=normalizePath(`${this.plugin.settings.folder}/模板`);
    const title=paperOnly?t("保存仅纸张模板（不含原PDF、图片、笔迹和文字）"):t("保存完整页面模板（会复制笔迹、文字和背景，不含录音）");
    const v=await form(this.app,title,[{key:'name',name:t("模板名称 · 保存到 ")+destination,value:paperOnly?'自定义纸张':page.title||'自定义模板'}],t("保存模板"));
    if(!v)return;
    if(this.book!==source||this.closed||!source.pages.includes(page))throw Error(t("原页面已变更，请重新打开模板保存。"));
    const titleName=v.name.trim();if(!titleName)throw Error(t("请输入模板名称。"));
    const book=paperOnly?paperOnlyTemplate(page,titleName):newBook(titleName);
    if(!paperOnly){
      book.pages=[clone(page)];delete book.pages[0].audio;
      if(book.pages[0].datedPlanner)delete book.pages[0].pdfLinks;
      const keys=new Set([page.background?.resource,...page.items.flatMap(o=>[o.resource,o.pdfNative?.resource])]);
      for(const k of keys)if(k){const r=source.resources[k];if(!r)throw Error(t("原页面引用的资源已经缺失。"));book.resources[k]=r;}
    }
    const folder=await this.plugin.folder(destination),name=titleName.replace(/[\\/:*?"<>|]/g,'-'),path=await this.plugin.unique(`${folder}/${name}.penbook`);
    await documentBackend(this.app).createDoc(full(this.app,path),book);
    new Notice(t("模板已保存：{0}",path));
  }
  private closePageAudio(){const panel=this.pageAudio;this.pageAudio=undefined;panel?.dispose();}
  private syncPageAudio(){
    if(this.pageAudio&&(this.pageAudio.page!==this.page||this.pageAudio.owner!==this.contentEl.ownerDocument||this.contentEl.ownerDocument.hidden))this.closePageAudio();
  }
  private openPageAudio(){
    if(!this.valid||this.closed||this.contentEl.ownerDocument.hidden||this.app.workspace.getActiveViewOfType(PenbookView)!==this)return;
    if(this.pageAudio){this.pageAudio.el.querySelector('button')?.focus({preventScroll:true});return;}
    const book=this.book,page=this.page,doc=this.contentEl.ownerDocument,vault=this.app.vault;
    const current=()=>this.valid&&!this.closed&&this.book===book&&this.page===page&&this.contentEl.ownerDocument===doc&&!doc.hidden&&this.app.workspace.getActiveViewOfType(PenbookView)===this?page:undefined;
    const panel=new PageAudioPanel(this.root,page,{
      current,id:uid,close:()=>this.closePageAudio(),notice:message=>{new Notice(message);},
      create:async(path,data)=>{
        if(!current())throw Error(t("页面已切换，未保存录音。"));
        await this.plugin.folder('Penbook Audio');
        if(!current())throw Error(t("页面已切换，未保存录音。"));
        await vault.createBinary(path,data);
      },
      read:async(path,bytes)=>{
        if(!current())return;
        const f=vault.getFileByPath(path);
        if(!f||f.stat.size!==bytes)return;
        return vault.readBinary(f);
      },
      attach:(target,ref)=>{
        if(current()!==target||target.locked)throw Error(t("页面状态变化。"));
        const before=this.snapshot();target.audio=[...pageRecordings(target),ref];this.changed(before);
      },
      removeReference:(target,id)=>{
        if(current()!==target||target.locked)return;
        const before=this.snapshot();target.audio=pageRecordings(target).filter(r=>r.id!==id);this.changed(before);
      }
    });
    this.root.insertBefore(panel.el,this.root.querySelector('.pb-workspace'));this.pageAudio=panel;
  }
  private openCustomPapers(){
    const notebook=this.book,page=this.page;
    const valid=()=>this.valid&&!this.closed&&this.book===notebook&&this.page===page;
    new CustomPaperGallery(this.app,async source=>{
      if(!valid())return;
      await this.finishGesture(true);if(!valid())return;
      const before=this.snapshot(),[paper]=copyPages(source.pages,source,notebook);
      notebook.pages.splice(this.index+1,0,paper);this.index++;this.selection.clear();this.changed(before);await this.flush();this.render();
    },valid).open();
  }
  private async loadTemplate(){const target=this.book,file=await pickFile(this.app,f=>f.extension==='penbook',t("选择模板笔记本（将插入第一页）"));if(!file)return;await readNotebook(this.app,file,async book=>{if(this.book!==target)return;const before=this.snapshot(),[p]=copyPages([book.pages[0]],book,target,id=>this.pageUrl(file.path,id));delete p.audio;target.pages.splice(this.index+1,0,p);this.index++;this.changed(before);await this.flush();this.render()});}
  private async insertMarkdown(){const f=await pickFile(this.app,f=>f.extension==='md',t("选择文本笔记"));if(!f)return;const text=await this.app.vault.read(f),before=this.snapshot();this.page.items.push({...item('text',50,50,this.page.width-100,Math.min(this.page.height-100,500),this.color),text,fontSize:18});this.changed(before);this.repaint();this.drawSidebar();}
  private exportMenu(){const menu=this.motionMenu();menu.setUseNativeMenu(false);const add=(title:string,fn:()=>void|Promise<void>)=>menu.addItem(i=>i.setTitle(this.menuCaption(title)).setIcon(`pb-${actionIcon(title)}`).onClick(()=>void this.run(fn)));
    add('导出 PDF…',()=>this.exportDialog());add('当前页 PNG',()=>this.exportPng());add('当前页 SVG（笔迹为矢量）',()=>this.exportSvg());add('Markdown 页面索引',()=>this.exportIndex());add('笔记本原始文件副本',async()=>{await this.flush();if(this.file){const base=await this.plugin.folder(this.plugin.settings.folder+'/导出'),out=await this.plugin.unique(base+'/'+this.safeName()+'.penbook');await this.app.vault.copy(this.file,out);new Notice(t("已保存：")+out)}});add('导出当前页预览供 Markdown 嵌入',()=>this.preview());this.showMenu(menu);
  }
  async exportDialog(){
    const book=this.book,current=this.page.id,destination=normalizePath(this.plugin.settings.folder+'/导出');
    const choice=await selectPdfPages(this.app,listPageChoices(book.pages),current,destination);
    if(!choice)return;
    if(this.book!==book||this.closed)throw Error(t("笔记本已切换，请重新选择导出页面。"));
    const pages=selectedPages(book.pages,choice.ids);
    await this.exportPdf(choice.mode,pages);
  }
  private async exportPdf(mode:'all'|'ink'|'background',pages:Page[]){
    const source=this.book;new Notice(t("正在生成 PDF…"));await this.flush();
    const currentPages=new Set(source.pages);
    if(this.book!==source||this.closed||pages.some(p=>!currentPages.has(p)))throw Error(t("原页面已变更，请重新选择导出页面。"));
    const resources={...source.resources},exportPages=exportPageSnapshots(pages,mode);
    const book={...source,pages:exportPages,resources},name=`${this.safeName()}${pages.length===1?`-第${source.pages.indexOf(pages[0])+1}页`:''}${mode==='all'?'':'-'+mode}.pdf`;
    const bytes=await this.pdfs.export(book,exportPages,this.renderer,mode);
    if(this.book!==source||this.closed)throw Error(t("笔记本已切换，未写入导出文件。"));
    return this.plugin.writeBinary(name,bytes);
  }
  private safeName(){return this.book.title.replace(/[\\/:*?"<>|]/g,'-');}
  private async exportPng(){const c=await this.pdfs.canvas(this.page,this.book,this.renderer,this.plugin.settings.exportScale);await this.plugin.writeBinary(`${this.safeName()}-第${this.index+1}页.png`,decode(c.toDataURL('image/png').split(',')[1]));}
  private async exportIndex(){const title=this.book.title.replace(/[\r\n]/g,' ');const text=[`# ${title}`,'',t("笔记本：[[{0}]]",this.file?.path),'',...this.book.pages.flatMap((p,i)=>[`## ${i+1}. ${p.title||t("未命名页面")}`,'',t("[打开此页](obsidian://penbook?vault={0}&file={1}&page={2})",encodeURIComponent(this.app.vault.getName()),encodeURIComponent(this.file?.path??''),p.id),p.tags.length?t("标签：")+p.tags.map(t=>'#'+t.replace(/\s/g,'-')).join(' '):'',...p.items.filter(o=>o.text).map(o=>o.text!),p.pdfText,''])].join('\n');const folder=await this.plugin.folder(this.plugin.settings.folder),path=await this.plugin.unique(`${folder}/${this.safeName()}-索引.md`),file=await this.app.vault.create(path,text);await this.app.workspace.getLeaf('tab').openFile(file);new Notice(t("页面索引已保存"));}
  private async preview(){if(!this.file)return;const c=await this.pdfs.canvas(this.page,this.book,this.renderer,.6),path=normalizePath(`${this.file.parent?.path??''}/${this.file.basename}.preview.png`),data=decode(c.toDataURL().split(',')[1]);const f=this.app.vault.getAbstractFileByPath(path);if(f instanceof TFile)await this.app.vault.modifyBinary(f,new Uint8Array(data).buffer);else await this.app.vault.createBinary(path,new Uint8Array(data).buffer);new Notice(t("预览已保存。可使用 penbook 代码块嵌入笔记本。"));}
  private async exportSvg(){
    const p=this.page;const bg=await this.pdfs.canvas(p,this.book,this.renderer,1,'background'),ctx=createEl('canvas').getContext('2d')!;
    const nodes=[`<image width="${p.width}" height="${p.height}" href="${bg.toDataURL()}"/>`];
    p.items.forEach((o,i)=>nodes.push(itemSvg(o,this.book,this.renderer,ctx,`item-${i}`)));bg.width=bg.height=1;
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}" height="${p.height}" viewBox="0 0 ${p.width} ${p.height}">${nodes.join('')}</svg>`;await this.plugin.writeBinary(`${this.safeName()}-第${this.index+1}页.svg`,new TextEncoder().encode(svg));
  }
}
