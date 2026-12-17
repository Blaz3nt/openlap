import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { PopoverController, MenuController, AlertController, ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Observable, Subscription, combineLatest, firstValueFrom, from, of, merge } from 'rxjs';
import { debounceTime, distinctUntilChanged, filter, map, mergeMap, pairwise, share, skipWhile, startWith, switchMap, take, tap, withLatestFrom } from 'rxjs/operators';

import { AppSettings, Options, RaceOptions, Track, TrackRecord } from '../app-settings';
import { ControlUnit } from '../carrera';
import { addChampionship, addRound, createRound, getCurrentChampionship } from '../championship/championship';
import { getCurrentTrack, setTrackRecord } from '../tracks/tracks';
import { AppService, ControlUnitService, LoggingService, SpeechService, I18nAlertService, I18nToastService } from '../services';

import { LeaderboardItem } from './leaderboard';
import { RmsMenu } from './rms.menu';
import { Session } from './session';

const compare = {
  'position': (lhs: LeaderboardItem, rhs: LeaderboardItem) => {
    return lhs.position - rhs.position;
  },
  'number':  (lhs: LeaderboardItem, rhs: LeaderboardItem) => {
    return lhs.id - rhs.id;
  }
};

@Component({
    templateUrl: 'rms.page.html',
    standalone: false
})
export class RmsPage implements OnDestroy, OnInit {

  mode: 'practice' | 'qualifying' | 'race';

  session: Session;

  options: Options;
  
  pitlane: Observable<boolean>;
  sectors: Observable<boolean>;
  items: Observable<LeaderboardItem[]>;

  lapcount: Observable<{count: number, total: number}>;

  start: Observable<number>;

  orientation: Observable<string>;

  legacyAndroid: Promise<boolean>;

  isBluetoothConnection: Observable<boolean>;
  isSerialConnection: Observable<boolean>;

  private results: LeaderboardItem[] = [];
  private recorded: Session = null;  // session already added to championship

  private track: Track = null;  // current track, if any
  private trackBest = Infinity;  // current track's record lap time
  private trackSave = Promise.resolve();

  private sessionSubscription: Subscription;
  private backButtonSubscription: Subscription;

  private subscription = new Subscription();

  constructor(public cu: ControlUnitService, private app: AppService,
    private logger: LoggingService, private settings: AppSettings, private speech: SpeechService,
    private popover: PopoverController, private translate: TranslateService, route: ActivatedRoute,
    private alertCtrl: AlertController, private menuCtrl: MenuController, private modalCtrl: ModalController, private alert: I18nAlertService,
    private toast: I18nToastService)
  {
    const mode = route.snapshot.paramMap.get('mode');
    switch (mode) {
    case 'practice':
    case 'qualifying':
    case 'race':
      this.mode = mode;
      break;
    default:
      this.mode = 'practice';
    }

    this.pitlane = cu.pipe(
      filter(cu => !!cu),
      mergeMap(cu => cu.getMode()), 
      startWith(0),
      distinctUntilChanged(),
      // switching fuel mode on physical CU seems to toggle this for a short time, but
      // also seems to be a bit unreliable, so debounce to avoid spurious updates
      debounceTime(250),
      map(value => (value & 0x03) != 0)
    );

    this.sectors = settings.getOptions().pipe(
      map(options => options.sectors)
    );

    this.isBluetoothConnection = settings.getConnection().pipe(
      map(connection => !!connection.backendFilter?.includes("web-bluetooth"))
    )

    this.isSerialConnection = settings.getConnection().pipe(
      map(connection => !!connection.backendFilter?.includes("web-serial"))
    )

    this.start = cu.pipe(
      filter(cu => !!cu),
      mergeMap(cu => cu.getStart()),
      distinctUntilChanged()
    );

    this.orientation = app.orientation;  // for showing/hiding additional icons

    // flag for older Android versions that require Location services and support USB OTG connections
    this.legacyAndroid = app.isAndroid() && app.isCordova() ?
      app.getDeviceInfo().then(device => (device.version < '12')) :
      Promise.resolve(false);
    }

  ngOnInit() {
    this.subscription.add(combineLatest([this.cu, this.getRaceOptions(this.mode)]).subscribe(([cu, options]) => {
      if (cu && options) {
        this.session = this.startSession(cu, options);
      } else {
        this.session = null;
      }
    }));
    this.subscription.add(this.settings.getOptions().subscribe(options => {
      this.options = options;
    }));
    this.subscription.add(this.settings.getTracks().subscribe(tracks => {
      const track = getCurrentTrack(tracks) || null;
      const saved = track?.record?.time ?? Infinity;
      if (track && this.track && track.id == this.track.id && saved != Infinity) {
        // keep a faster lap from this session that may not have been saved yet
        this.trackBest = Math.min(this.trackBest, saved);
      } else {
        this.trackBest = saved;
      }
      this.track = track;
    }));
  }

  private saveTrackRecord(trackId: string, record: TrackRecord) {
    // serialize saves, so a slower lap saved late never overwrites a faster one
    this.trackSave = this.trackSave.then(async () => {
      const tracks = setTrackRecord(await firstValueFrom(this.settings.getTracks()), trackId, record);
      if (tracks) {
        await this.settings.setTracks(tracks);
        this.logger.info('New track record', record);
      }
    }).catch(error => {
      this.logger.error('Error saving track record', error);
    });
  }

  startSession(cu: ControlUnit, options: RaceOptions) {
    const session = new Session(cu, options);
    this.results = [];

    this.lapcount = session.currentLap.pipe(
      map(lap => {
        return {
          count: lap,
          total: options.laps
        };
      }),
      startWith({
          count: 0,
          total: options.laps
      })
    );

    const drivers = this.settings.getDrivers().pipe(switchMap(drivers => {
      const observables = drivers.map((obj, index) => {
        const code = obj.code || '#' + (index + 1);
        if (obj.name) {
          return of({name: obj.name, code: code, color: obj.color});
        } else {
          return this.getTranslations('Driver {{number}}', {number: index + 1}).pipe(map((name: string) => {
            return {name: name, code: code, color: obj.color}
          }));
        }
      });
      return combineLatest(observables);
    }));

    const best = [Infinity, Infinity, Infinity, Infinity];
    const events = merge(
      session.grid.pipe(
        map(obs => obs.pipe(pairwise())),
        mergeMap(obs => obs),
        mergeMap(([prev, curr]) => {
          const events = [];
          // track record: a lap just completed by a driven car (not Autonomous/Pace Car)
          // that is faster than the current track's record
          let trackRecord = false;
          const lap = curr.laps > prev.laps ? curr.last[0] : undefined;
          if (this.track && curr.id < 6 && lap > 0 && lap < this.trackBest) {
            this.trackBest = lap;
            trackRecord = true;
            events.push(['trackrecord', curr.id, {track: this.track.id, time: lap, car: curr.id}]);
          }
          curr.best.forEach((time, index) => {
            if ((time || Infinity) < best[index]) {
              // the very first time of the session is trivially the fastest, so only
              // announce improvements on it; a track record replaces the fastest lap message
              const first = best[index] == Infinity;
              best[index] = time;
              if (!first && !(index == 0 && trackRecord)) {
                events.push([index ? 'bests' + index : 'bestlap', curr.id]);
              }
            }
          });
          if (!curr.finished && curr.time) {
            if (curr.fuel < prev.fuel) {
              events.push(['fuel' + curr.fuel, curr.id]);
            }
            if (curr.pit && !prev.pit) {
              events.push(['pitenter', curr.id]);
            }
            if (!curr.pit && prev.pit) {
              events.push(['pitexit', curr.id]);
            }
          }
          return from(events);
        }),
      ),
      session.ranking.pipe(
        filter(items => items.length > 0 && options.mode == 'race'),
        map(items => items.map(e => {return {id: e.id, finished: e.finished}})),
        pairwise(),
        filter(([_, curr]) => curr[0].finished),
        mergeMap(([prev, curr]) => {
          const events = [];
          if (!prev[0].finished && curr[0].finished) {
            if (curr.length > 1) {
              events.push(['finished1st', curr[0].id]);
            } else {
              events.push(['finished', null]);
            }
          }
          if (curr.length >= 2 && !prev[1]?.finished && curr[1].finished) {
            events.push(['finished2nd', curr[1].id]);
          }
          if (curr.length >= 3 && !prev[2]?.finished && curr[2].finished) {
            events.push(['finished3rd', curr[2].id]);
          }
          return from(events);
        }),
      ),
      session.ranking.pipe(
        filter(items => items.length != 0 && options.mode == 'race'),
        map(items => items[0]),
        pairwise(),
        filter(([prev, curr]) => prev.id != curr.id),
        map(([_, curr]) => ['newleader', curr.id])
      ),
      session.timer.pipe(
        filter(time => {
          return options.time >= 120_000 && time <= 60_000 && !session.finished.value;
        }),
        take(1),
        map(() => ['oneminute', null])
      ),
      session.timer.pipe(
        map(time => [time, session.finished.value]),
        pairwise(),
        map(([prev, curr]) => [curr[0], prev[1]]),
        filter(([time, fin]) => {
          return time == 0 && !fin;
        }),
        take(1),
        map(() => ['timeout', null])
      ),
      session.yellowFlag.pipe(
        distinctUntilChanged(),
        skipWhile(value => !value),
        map(value => [value ? 'yellowflag' : 'greenflag', null])
      ),
      session.allFinished.pipe(
        filter(v => v),
        take(1),
        map(() => ['alldone', null])  // TODO: add notification, qualifying vs. race?
      ),
      this.lapcount.pipe(
        filter(laps => {
          return options.laps >= 10 && laps.count === options.laps - 4 && !session.finished.value;
        }),
        take(1),
        map(() => ['fivelaps', null])  // TODO: threelaps, too?
      ),
      this.lapcount.pipe(
        filter(laps => {
          return options.laps && laps.count === options.laps && !session.finished.value;
        }),
        take(1),
        map(() => ['finallap', null])
      ),
      this.start.pipe(
        distinctUntilChanged(),
        filter(value => value === 9),
        map(() => ['falsestart', null])
      )
    ).pipe(
      withLatestFrom(drivers),
      map(([[event, id, data], drivers]) => {
        return <[string, any, any]>[event, id !== null ? drivers[id] : null, data];
      })
    );

    const order = this.settings.getOptions().pipe(
      map(options => options.fixedorder ? 'number' : 'position')
    );
    const gridpos = [];
    const pitfuel = [];
    this.items = combineLatest([session.ranking, drivers, order]).pipe(
      map(([ranks, drivers, order]) => {
        const items = ranks.map((item, index) => {
          if (options.mode == 'race' && gridpos[item.id] === undefined && item.time !== undefined) {
            gridpos[item.id] = index;
          }
          if (!item.pit || item.fuel < pitfuel[item.id]) {
            pitfuel[item.id] = item.fuel;
          }
          return Object.assign({}, item, {
            position: index,
            driver: drivers[item.id],
            gridpos: gridpos[item.id],
            refuel: item.pit && item.fuel > pitfuel[item.id]
          });
        });
        items.sort(compare[order || 'position']);
        return items;
      }),
      tap(items => this.results = items),
      share()
    );

    if (this.sessionSubscription) {
      this.sessionSubscription.unsubscribe();
    }
    this.sessionSubscription = events.pipe(withLatestFrom(
      this.settings.getOptions(),
      this.settings.getNotifications(),
      this.getTranslations('notifications')
    )).subscribe(([[event, driver, data], options, notifications, translations]) => {
      this.logger.debug('Race event: ' + event, driver);
      if (event == 'trackrecord') {
        this.saveTrackRecord(data.track, {
          time: data.time,
          name: driver?.name,
          car: data.car,
          date: Date.now(),
          mode: this.mode
        });
      }
      if (options.speech && notifications[event] && notifications[event].enabled) {
        let message = notifications[event].message || translations[event];
        if (driver && driver.name) {
          this.speech.speak(driver.name + ': ' + message);
        } else {
          this.speech.speak(message);
        }
      }
    });

    this.sessionSubscription.add(
      this.lapcount.subscribe({
        next: laps => {
          cu.setLap(laps.count);
        },
        error: error => {
          this.logger.error('Lap counter error:', error);
        },
        complete: () => {
          this.logger.info('Lap counter finished');
        }
      })
    );

    this.sessionSubscription.add(
      events.pipe(
        filter(([event]) => event == 'alldone'),
        withLatestFrom(this.getRaceOptions(options.mode))
      ).subscribe(([[,], options]) => {
        if (options.stopfin) {
          cu.toggleStart();  // TODO: read state?
        }
      })
    );

    if (options.mode != 'practice') {
      const start = cu.getStart();
      firstValueFrom(start).then(value => {
        if (value === 0) {
          cu.toggleStart();
        }
        // wait until startlight goes off; TODO: subscribe/unsubscribe?
        firstValueFrom(cu.getStart().pipe(pairwise(),filter(([prev, curr]) => {
          return prev != 0 && curr == 0;
        }))).then(() => {
          this.logger.info('Start ' + options.mode + ' mode');
          session.start();
        });
      });

    }

    return session;
  }

  ngOnDestroy() {
    if (this.sessionSubscription) {
      this.sessionSubscription.unsubscribe();
    }
    this.subscription.unsubscribe();
  }

  ionViewDidEnter() {
    this.backButtonSubscription = this.app.backButton.subscribe(async () => {
      
      if (await this.menuCtrl.isOpen()) {
        await this.menuCtrl.close();
        return; 
      }

      if (await this.popover.getTop()) {
        await this.popover.dismiss();
        return;
      }

      if (await this.modalCtrl.getTop()) {
        await this.modalCtrl.dismiss();
        return;
      }

      if (await this.alertCtrl.getTop()) {
        await this.alertCtrl.dismiss();
        return;
      }

      this.onExitApp();
    });
  }

  ionViewWillLeave(){
    this.backButtonSubscription.unsubscribe();
  }

  restartSession() {
    if (this.session) {
      this.session = this.startSession(this.session.cu, this.session.options);
    }
  }

  cancelSession() {
    if (this.session) {
      this.session.stop();
    }
  }

  private getRaceOptions(mode: string) {
    switch (mode) {
      case 'race':
        return this.settings.getRaceSettings();
      case 'qualifying':
        return this.settings.getQualifyingSettings();
      default:
        return of(new RaceOptions('practice'));
    }
  }

  toggleSpeech() {
    if (this.options) {
      this.settings.setOptions(Object.assign({}, this.options, {speech: !this.options.speech}));
    }
  }

  toggleYellowFlag() {
    if (this.session) {
      this.session.toggleYellowFlag();
    }
  }

  canAddToChampionship() {
    return this.mode == 'race' && !!this.session && this.session.finished.value &&
      this.recorded !== this.session && this.results.length != 0;
  }

  async addToChampionship() {
    if (!this.canAddToChampionship()) {
      return;
    }
    const session = this.session;
    const round = createRound(this.results, session.options);
    if (!round.results.length) {
      return;
    }
    try {
      let championships = await firstValueFrom(this.settings.getChampionships());
      if (!getCurrentChampionship(championships)) {
        // no championship yet: create one on the spot
        const name = await this.promptChampionshipName();
        if (!name) {
          return;
        }
        championships = addChampionship(championships, name);
      }
      championships = addRound(championships, round);
      await this.settings.setChampionships(championships);
      this.recorded = session;
      const championship = getCurrentChampionship(championships);
      this.logger.info('Added round ' + championship.rounds.length + ' to ' + championship.name);
      this.toast.showShortCenter('Added to {{name}}', {name: championship.name});
    } catch (error) {
      this.logger.error('Error adding to championship', error);
    }
  }

  private async promptChampionshipName(): Promise<string> {
    const placeholder = await firstValueFrom(this.translate.get('Championship name'));
    return new Promise(resolve => {
      this.alert.show({
        header: 'New championship',
        inputs: [{name: 'name', type: 'text', placeholder: placeholder}],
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

  showMenu(event: Event) {
    return this.popover.create({
      component: RmsMenu,
      componentProps: {
        mode: this.mode,
        active: this.session && !this.session.finished.value && this.mode != 'practice',
        restart: () => this.restartSession(),
        cancel:  () => this.cancelSession(),
        canAddToChampionship: this.canAddToChampionship(),
        addToChampionship: () => this.addToChampionship()
      }, 
      event: event
    }).then(menu => {
      menu.present();
    });
  }

  // see https://github.com/ngx-translate/core/issues/330
  private getTranslations(key: string, params?: Object) {
    return this.translate.stream(key, params);
  }

  onExitApp() {
    this.alert.show({
      message: 'Exit Open Lap?',
      buttons: [{
        text: 'Cancel',
        role: 'cancel',
      }, {
        text: 'OK',
        handler: () => this.exit()
      }]
    });
  }

 private exit() {
    this.logger.info('Exiting application');
    if (this.cu.value) {
      this.cu.value.disconnect().catch(error => {
        this.logger.error('Error disconnecting from CU:', error);
      }).then(() => {
        this.app.exit();
      });
    } else {
      this.app.exit();
    }
    this.logger.info('Exited application');
  }
}
