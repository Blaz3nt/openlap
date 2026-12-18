import { Component, OnDestroy, OnInit } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { Subscription } from 'rxjs';

import { AppSettings, History, SessionRecord } from '../app-settings';
import { getLapStats, getModeName, removeSession } from '../history/history';
import { I18nAlertService, LoggingService } from '../services';

interface SessionItem {
  record: SessionRecord;
  icon: string;
  title: string;
  winner?: string;
  winnerColor?: string;
  best?: number;
  laps: number;
  drivers: number;
}

const ICONS = {
  practice: 'speedometer-sharp',
  qualifying: 'stopwatch-sharp',
  race: 'trophy-sharp'
};

@Component({
    templateUrl: 'results-list.page.html',
    styleUrls: ['results-list.page.scss'],
    standalone: false
})
export class ResultsListPage implements OnDestroy, OnInit {

  filter: 'all' | 'race' | 'qualifying' | 'practice' = 'all';

  history = new History();

  private subscription: Subscription;

  constructor(
    private alert: I18nAlertService,
    private logger: LoggingService,
    private settings: AppSettings,
    private translate: TranslateService)
  {}

  ngOnInit() {
    this.subscription = this.settings.getHistory().subscribe(history => {
      this.history = history;
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  get items(): SessionItem[] {
    return this.history.sessions
      .filter(s => this.filter == 'all' || s.mode == this.filter)
      .slice()
      .reverse()
      .map(record => {
        const first = record.results[0];
        const best = Math.min(...record.results.map(r => getLapStats(r).best || Infinity));
        return {
          record,
          icon: ICONS[record.mode],
          title: getModeName(record.mode),
          winner: first ? (first.name || this.translate.instant('Driver {{number}}', {number: first.id + 1})) : undefined,
          winnerColor: first?.color,
          best: isFinite(best) ? best : undefined,
          laps: Math.max(0, ...record.results.map(r => r.laps)),
          drivers: record.results.filter(r => r.laps > 0).length
        };
      });
  }

  trackItem(_: number, item: SessionItem) {
    return item.record.id;
  }

  confirmDelete(item: SessionItem, event: Event) {
    event.stopPropagation();
    event.preventDefault();
    this.alert.show({
      message: 'Delete this session? It will no longer count towards driver profiles.',
      buttons: [{
        text: 'Cancel',
        role: 'cancel'
      }, {
        text: 'Delete',
        role: 'destructive',
        handler: () => {
          this.settings.setHistory(removeSession(this.history, item.record.id)).catch(error => {
            this.logger.error('Error deleting session', error);
          });
        }
      }]
    });
  }
}
