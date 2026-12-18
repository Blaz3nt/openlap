import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { Subscription, combineLatest } from 'rxjs';

import { AppSettings } from '../app-settings';
import { getModeName } from '../history/history';

import { Profile, getProfiles } from './profiles';

// All driver profiles, or one in detail when the route has a key.
@Component({
    templateUrl: 'profiles.page.html',
    styleUrls: ['profiles.page.scss'],
    standalone: false
})
export class ProfilesPage implements OnDestroy, OnInit {

  profiles: Profile[] = [];

  profile: Profile = null;

  key: string = null;

  loaded = false;

  private subscription: Subscription;

  constructor(private route: ActivatedRoute, private settings: AppSettings) {}

  ngOnInit() {
    this.key = this.route.snapshot.paramMap.get('key');
    this.subscription = combineLatest([
      this.settings.getHistory(),
      this.settings.getTracks(),
      this.settings.getChampionships()
    ]).subscribe(([history, tracks, championships]) => {
      this.profiles = getProfiles(history, tracks, championships);
      this.profile = this.key ? this.profiles.find(p => p.key == this.key) || null : null;
      this.loaded = true;
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  modeName(mode: string) {
    return getModeName(mode as any);
  }

  winRate(p: Profile) {
    return p.races ? Math.round(100 * p.wins / p.races) : 0;
  }

  trackProfile(_: number, p: Profile) {
    return p.key;
  }
}
