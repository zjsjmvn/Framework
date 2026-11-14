/** Cocos 应用的常用入口；平台 provider 由应用显式按需导入。 */
export { default as GameContext } from '../core/game-context';
export { InjectService } from '../core/services/i-service';
export type { default as IService } from '../core/services/i-service';
export { default as Thor } from '../core/ui/ui-killer/thor';
export { default as UIBase } from '../core/ui/ui-framework/ui-base';
export { default as UIPopup, UIData } from '../core/ui/ui-framework/ui-popup';
export { default as UIManager, CacheMode, PopupParams, PopupCancelledError } from '../core/ui/ui-framework/ui-manager';
export { resLoader, ResLoader } from '../core/utils/res-loader';
export { AudioManager, AudioEffectSession } from '../core/services/audio/audio-manager';
export { EventManager } from '../core/services/event/event-manager';
export { CanvasAdapter, ResolutionType } from '../core/utils/canvas-adapter';
export { default as RedDotManager } from '../core/ui/red-dot/red-dot-manager';
export { default as RedDotComponent } from '../core/ui/red-dot/red-dot-component';
export { VM } from '../core/ui/mvvm/vm-manager';
export { CodeVMBindingScope } from '../core/ui/mvvm/code-vm-binding-scope';
export { EntityLink } from '../libs/ecs/entity-link';
export { GuideService } from '../core/guide-next/guide-service';
export { GuideAnchor } from '../core/guide-next/guide-anchor';
