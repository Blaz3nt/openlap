import { Component, OnDestroy, OnInit } from '@angular/core';

import { IonSelect } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Subscription, combineLatest, firstValueFrom } from 'rxjs';

import { AppSettings, Championship, Championships, ChampionshipRound, Driver } from '../app-settings';
import { I18nAlertService, LoggingService } from '../services';

import {
  Standing, addChampionship, formatPoints, getCurrentChampionship, getPoints, getStandings,
  parsePoints, removeChampionship, updateChampionship
} from './championship';

const NEW_CHAMPIONSHIP = '__new_championship__';  // ion-select value for "New championship…"

@Component({
    templateUrl: 'championship.page.html',
    styleUrls: ['championship.page.scss'],
    standalone: false
})
export class ChampionshipPage implements OnDestroy, OnInit {

  readonly newChampionship = NEW_CHAMPIONSHIP;

  segment: 'standings' | 'rounds' | 'scoring' = 'standings';

  championships = new Championships();

  // the selected championship; races are added to this one
  championship: Championship = null;

  drivers: Driver[] = [];

  standings: Standing[] = [];

  pointsText = '';

  private subscription: Subscription;

  constructor(
    private alert: I18nAlertService,
    private logger: LoggingService,
    private settings: AppSettings,
    private translate: TranslateService)
  {}

  ngOnInit() {
    this.subscription = combineLatest([
      this.settings.getChampionships(),
      this.settings.getDrivers()
    ]).subscribe(([championships, drivers]) => {
      this.championships = championships;
      this.championship = getCurrentChampionship(championships) || null;
      this.drivers = drivers;
      this.standings = this.championship ? getStandings(this.championship) : [];
      this.pointsText = this.championship ? formatPoints(this.championship.points) : '';
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  // top three on a podium (2nd, 1st, 3rd from left to right); an ended
  // championship gets its podium even with only two drivers
  get podium(): {pos: number, standing: Standing}[] {
    const s = this.standings;
    if (s.length >= 3) {
      return [{pos: 2, standing: s[1]}, {pos: 1, standing: s[0]}, {pos: 3, standing: s[2]}];
    } else if (s.length == 2 && this.championship?.ended) {
      return [{pos: 2, standing: s[1]}, {pos: 1, standing: s[0]}];
    } else {
      return [];
    }
  }

  get champion(): Standing {
    return this.championship?.ended ? this.standings[0] : undefined;
  }

  // the margin of the title win, in points
  get margin(): number {
    return this.standings.length >= 2 ? this.standings[0].points - this.standings[1].points : undefined;
  }

  // set when the championship is ended here, so the confetti falls just then
  celebrate = false;

  // confetti pieces in the podium drivers' colours and gold
  get confetti() {
    if (!this._confetti) {
      const colors = ['#d4af37', '#c0c4c8', '#b87333', ...this.podium.map(p => this.getColor(p.standing.id))].filter(c => c);
      this._confetti = Array.from({length: 48}, (_, i) => ({
        left: Math.round(Math.random() * 100),
        delay: (Math.random() * 1.2).toFixed(2),
        duration: (2.4 + Math.random() * 1.6).toFixed(2),
        rotate: Math.round(Math.random() * 360),
        color: colors[i % colors.length]
      }));
    }
    return this._confetti;
  }

  private _confetti: {left: number, delay: string, duration: string, rotate: number, color: string}[];

  // everyone not on the podium
  get rest(): Standing[] {
    return this.standings.slice(this.podium.length);
  }

  get rounds() {
    // most recent first
    const rounds = this.championship ? this.championship.rounds : [];
    return rounds.map((round, index) => ({round, index})).reverse();
  }

  getColor(id: number) {
    return this.drivers[id]?.color;
  }

  getName(id: number, name?: string) {
    return name || this.drivers[id]?.name;
  }

  getPoints(result) {
    return getPoints(result, this.championship);
  }

  onSelectChampionship(event) {
    const value: string = event.detail.value;
    const select: IonSelect = event.target;
    if (value == NEW_CHAMPIONSHIP) {
      select.value = this.championships.current;  // in case the prompt is cancelled
      this.createChampionship();
    } else if (value != this.championships.current) {
      this.save(Object.assign(new Championships(), this.championships, {current: value}));
    }
  }

  async createChampionship() {
    const name = await this.promptName('New championship');
    if (name) {
      this.save(addChampionship(this.championships, name));
    }
  }

  showOptions() {
    const championship = this.championship;
    if (!championship) {
      return;
    }
    this.alert.show({
      header: championship.name,
      buttons: [championship.ended ? {
        text: 'Reopen championship',
        handler: () => this.update({ended: undefined})
      } : {
        text: 'End championship',
        handler: () => this.confirmEnd(championship)
      }, {
        text: 'Rename',
        handler: () => {
          this.promptName('Rename championship', championship.name).then(name => {
            if (name) {
              this.save(updateChampionship(this.championships, championship.id, {name: name}));
            }
          });
        }
      }, {
        text: 'Delete',
        role: 'destructive',
        handler: () => this.confirmDelete(championship)
      }, {
        text: 'Cancel',
        role: 'cancel'
      }]
    });
  }

  onChangePoints(event) {
    this.update({points: parsePoints(event.detail.value)});
    event?.target?.getInputElement().then(e => e.blur());
  }

  onChangeFastestLap(event) {
    const value = parseInt(event.detail.value) || 0;
    this.update({fastestLap: Math.max(0, value)});
    event?.target?.getInputElement().then(e => e.blur());
  }

  deleteRound(index: number) {
    this.alert.show({
      message: 'Delete this round?',
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'OK',
        handler: () => {
          this.update({rounds: this.championship.rounds.filter((_, i) => i != index)});
        }
      }]
    });
  }

  trackRound(_: number, item: {round: ChampionshipRound, index: number}) {
    return item.round.date;
  }

  confirmEnd(championship: Championship) {
    this.alert.show({
      header: 'End championship',
      message: 'End {{name}} and crown the champion? No more races can be added; you can reopen it later.',
      messageParams: {name: championship.name},
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'End championship',
        handler: () => {
          this.celebrate = true;
          this.segment = 'standings';
          this.save(updateChampionship(this.championships, championship.id, {ended: Date.now()}));
        }
      }]
    });
  }

  private confirmDelete(championship: Championship) {
    this.alert.show({
      message: 'Delete this championship and all its rounds?',
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'OK',
        handler: () => this.save(removeChampionship(this.championships, championship.id))
      }]
    });
  }

  private async promptName(header: string, value = ''): Promise<string> {
    const placeholder = await firstValueFrom(this.translate.get('Championship name'));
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

  private update(changes: Partial<Championship>) {
    if (this.championship) {
      this.save(updateChampionship(this.championships, this.championship.id, changes));
    }
  }

  private save(championships: Championships) {
    this.settings.setChampionships(championships).catch(error => {
      this.logger.error('Error saving championships', error);
    });
  }
}
