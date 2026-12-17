import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';

import { PopoverController } from '@ionic/angular';

import { Observable, Subject, Subscription, firstValueFrom } from 'rxjs';
import { debounceTime, filter, groupBy, map, mergeMap, switchMap } from 'rxjs/operators';

import { AppSettings, Driver, Options, Tuning } from '../app-settings';
import { AppService, ControlUnitService, LoggingService } from '../services';

import { TuningMenu } from './tuning.menu';

// null: unknown; the CU can't report these, so values come from what this app last sent
function createModels() {
  return [0, 1, 2, 3, 4, 5].map(id => ({
    id: id,
    speed: null,
    brake: null,
    fuel: null
  }));
}

@Component({
    templateUrl: 'tuning.page.html',
    styleUrls: ['tuning.page.scss'],
    standalone: false
})
export class TuningPage implements OnDestroy, OnInit {

  connected: Observable<boolean>;

  drivers: Observable<Driver[]>;

  options: Observable<Options>;

  orientation: Observable<string>;

  models = createModels();

  locked = false;

  type = 'speed';

  readonly placeholder = 'Driver {{number}}';

  readonly fromCU = {
    'speed': [0, 1, 2, 3, 5, 6, 7, 9, 11, 13, 15],
    'brake': [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    'fuel':  [0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  };

  readonly toCU = {
    'speed': [1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10],
    'brake': [1, 1, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    'fuel':  [1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10]
  }

  private subject = new Subject<{type: string, id: number}>();

  private subscription: Subscription;

  // when values were last sent from this app (null: never)
  lastSent: number = null;

  constructor(private logger: LoggingService, private cu: ControlUnitService, private popover: PopoverController,
    private ref: ChangeDetectorRef, app: AppService, private settings: AppSettings
  ) {
    this.connected = cu.pipe(
      filter(cu => !!cu),
      switchMap(cu => cu.getState()),
      map(state => state == 'connected')
    );
    this.drivers = settings.getDrivers();
    this.options = settings.getOptions();
    this.orientation = app.orientation;
  }

  ngOnInit() {
    this.loadRemembered();
    this.subscription = this.subject.pipe(
      groupBy(event => event.id),
      mergeMap(group => group.pipe(debounceTime(400)))
    ).subscribe((event) => {
      for (let model of (event.id !== undefined ? [this.models[event.id]] : this.models)) {
        switch (event.type) {
        case 'speed':
          this.cu.value?.setSpeed(model.id, model.speed);
          break;
        case 'brake':
          this.cu.value?.setBrake(model.id, model.brake);
          break;
        case 'fuel':
          if (model.id < 4) {
            this.cu.value?.setFuel(model.id, model.fuel);
          }
          break;
        }
      }
      this.remember();
    });
  }

  // show the values last sent from this app, since the CU can't report them
  private async loadRemembered() {
    try {
      const tuning = await firstValueFrom(this.settings.getTuning());
      tuning.cars.forEach((car, id) => {
        const model = this.models[id];
        if (car && model) {
          model.speed = car.speed ?? null;
          model.brake = car.brake ?? null;
          model.fuel = car.fuel ?? null;
        }
      });
      this.lastSent = tuning.updated ?? null;
      this.ref.detectChanges();
    } catch (error) {
      this.logger.error('Error loading remembered tuning', error);
    }
  }

  private remember() {
    if (!this.cu.value) {
      return;  // nothing was actually sent
    }
    const tuning = Object.assign(new Tuning(), {
      cars: this.models.map(m => ({speed: m.speed, brake: m.brake, fuel: m.fuel})),
      updated: Date.now()
    });
    this.lastSent = tuning.updated;
    this.settings.setTuning(tuning).catch(error => {
      this.logger.error('Error saving tuning', error);
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
    this.subject.complete();
  }

  applyAll() {
    for (let model of this.models) {
      if (model.speed !== null) {
        this.cu.value?.setSpeed(model.id, model.speed);
      }
      if (model.brake !== null) {
        this.cu.value?.setBrake(model.id, model.brake);
      }
      if (model.fuel !== null && model.id < 4) {
        this.cu.value?.setFuel(model.id, model.fuel);
      }
    }
    this.remember();
  }

  showMenu(event) {
    return this.popover.create({
      component: TuningMenu, 
      componentProps: {
        apply: () => this.applyAll()
      },
      event: event
    }).then(menu => {
      menu.present();
    });
  }

  update(type: string, event: any, id?: number) {
    const value = event.detail.value;
    for (let model of (id !== undefined ? [this.models[id]] : this.models)) {
      if (type != 'fuel' || model.id < 4) {
        this.logger.debug('Set', type, 'to', value, 'for', model.id);
        model[type] = value;
      }
    }
    this.subject.next({id: id, type: type});
    this.ref.detectChanges();
  }

  updateCU(type: string, event: any, id?: number) {
    let value = event.detail.value;
    switch (type) {
    case 'speed':
      value = this.fromCU.speed[event.detail.value];
      break;
    case 'brake':
      value = this.fromCU.brake[event.detail.value];
      break;
    case 'fuel':
      value = this.fromCU.fuel[event.detail.value];
      break;
    }
    this.update(type, {detail: {value: value}}, id);
  }
}
