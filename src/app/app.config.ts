import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideShyIcons, provideShyTheme } from '@shyland-dev/ui';
import {
  iconFullscreen,
  iconFullscreenExit,
  iconRecordCircle,
  iconRecordCircleFill,
  iconSliders,
  iconVolumeMute,
  iconVolumeUp,
  iconXLg,
} from '@shyland-dev/ui/icons';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Só escuro: o fundo preto faz parte da proposta do site.
    provideShyTheme({ defaultMode: 'dark', storageKey: 'sensorial-fruits-theme' }),
    provideShyIcons(
      iconFullscreen,
      iconFullscreenExit,
      iconRecordCircle,
      iconRecordCircleFill,
      iconSliders,
      iconVolumeMute,
      iconVolumeUp,
      iconXLg,
    ),
  ],
};
