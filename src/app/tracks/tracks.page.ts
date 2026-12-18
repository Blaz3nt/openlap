import { Component, OnDestroy, OnInit } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { Subscription, firstValueFrom } from 'rxjs';

import { AppSettings, Track, Tracks } from '../app-settings';
import { I18nAlertService, LoggingService } from '../services';

import { addTrack, getModeRecord, removeTrack, updateTrack } from './tracks';

@Component({
    templateUrl: 'tracks.page.html',
    styleUrls: ['tracks.page.scss'],
    standalone: false
})
export class TracksPage implements OnDestroy, OnInit {

  tracks = new Tracks();

  readonly modes = [
    {mode: 'race', name: 'Race'},
    {mode: 'qualifying', name: 'Qualifying'},
    {mode: 'practice', name: 'Free Practice'}
  ];

  modeRecord(track: Track, mode: string) {
    return getModeRecord(track, mode);
  }

  private subscription: Subscription;

  constructor(
    private alert: I18nAlertService,
    private logger: LoggingService,
    private settings: AppSettings,
    private translate: TranslateService)
  {}

  ngOnInit() {
    this.subscription = this.settings.getTracks().subscribe(tracks => {
      this.tracks = tracks;
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  select(track: Track) {
    this.save(Object.assign(new Tracks(), this.tracks, {current: track.id}));
  }

  async add() {
    const name = await this.promptName('New track');
    if (name) {
      this.save(addTrack(this.tracks, name));
    }
  }

  showOptions(track: Track, event: Event) {
    event.stopPropagation();
    this.alert.show({
      header: track.name,
      buttons: [{
        text: 'Rename',
        handler: () => {
          this.promptName('Rename track', track.name).then(name => {
            if (name) {
              this.save(updateTrack(this.tracks, track.id, {name: name}));
            }
          });
        }
      }, {
        text: 'Clear record',
        handler: () => {
          this.save(updateTrack(this.tracks, track.id, {record: undefined, records: undefined}));
        }
      }, {
        text: 'Delete',
        role: 'destructive',
        handler: () => this.confirmDelete(track)
      }, {
        text: 'Cancel',
        role: 'cancel'
      }]
    });
  }

  private confirmDelete(track: Track) {
    this.alert.show({
      message: 'Delete this track and its record?',
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'OK',
        handler: () => this.save(removeTrack(this.tracks, track.id))
      }]
    });
  }

  private async promptName(header: string, value = ''): Promise<string> {
    const placeholder = await firstValueFrom(this.translate.get('Track name'));
    return new Promise(resolve => {
      this.alert.show({
        header: header,
        inputs: [{name: 'name', type: 'text', value: value, placeholder: placeholder}],
        buttons: [{
          text: 'Cancel',
          role: 'cancel',
          handler: () => resolve(null)
        }, {
          text: 'OK',
          handler: data => resolve((data?.name || '').trim() || null)
        }]
      });
    });
  }

  private save(tracks: Tracks) {
    this.settings.setTracks(tracks).catch(error => {
      this.logger.error('Error saving tracks', error);
    });
  }
}
