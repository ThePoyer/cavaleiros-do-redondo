import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation, withViewTransitions } from '@angular/router';
import { routes } from './app.routes';
import { ConfigService } from './background/config.service';
import { DataService } from './background/data.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withHashLocation(), withViewTransitions({ skipInitialTransition: true })),
    provideAppInitializer(async () => {
      const data = inject(DataService);
      const config = inject(ConfigService);
      await Promise.all([data.load(), config.load()]);
    }),
  ],
};
