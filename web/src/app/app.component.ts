import { ChangeDetectionStrategy, Component, OnInit, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { ToastHostComponent } from './shared/toast-host.component';
import { SupportFooterComponent } from './support/support-footer.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastHostComponent, SupportFooterComponent],
  // The support footer is mounted here ONLY for routes that render straight
  // into the root outlet (intake, signup, consent, terms, privacy) — the
  // pre-login screens where a stuck user has no sidebar to reach help from.
  // Signed-in routes deliberately have NO footer strip: their support contacts
  // live behind the "Need Help?" sidebar tab (/support), and this copy stands
  // down there via the rendersSupportFooterInLayout route flag.
  template: `
    <router-outlet />
    <app-support-footer mountedIn="shell" />
    <app-toast-host></app-toast-host>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements OnInit {
  private platformId = inject(PLATFORM_ID);

  ngOnInit() {
    // Initialize theme to 'light' on application start
    if (isPlatformBrowser(this.platformId)) {
      // Set light theme explicitly
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.style.colorScheme = 'light';

      // Store preference in localStorage
      localStorage.setItem('theme', 'light');
    }
  }
}
