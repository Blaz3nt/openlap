import { Component, OnDestroy, OnInit } from '@angular/core';

import { Subscription, combineLatest } from 'rxjs';

import { AppSettings, RaceOptions } from '../app-settings';
import { ControlUnitButton } from '../carrera';
import { ControlUnitService, LoggingService } from '../services';

type CarType = 'ghost' | 'pace';

interface Step {
  text: string;
  action?: 'code';  // this step is done by the app: press CODE on the Control Unit
}

// Programming steps from the Carrera DIGITAL 132 manual: CODE twice for the
// autonomous ("ghost") car, three times for the pace car, then the controller.
const STEPS: {[type: string]: Step[]} = {
  ghost: [
    {text: 'Put the car you want as the ghost car on the track. Take every other car off.'},
    {text: 'Tap "Press CODE". The app presses CODE twice for you; the first two LEDs on the Control Unit light up.', action: 'code'},
    {text: 'Press the lane-change button on a controller. LEDs 3 to 5 light up one after another. Wait until the middle LED lights again.'},
    {text: 'Pull the controller\'s throttle until the car drives at the speed you want the ghost car to go.'},
    {text: 'Press the lane-change button again. The ghost car is programmed and keeps this speed until you program it again.'}
  ],
  pace: [
    {text: 'You need the pit lane add-on for a pace car. Put the car you want as the pace car on the track and take every other car off.'},
    {text: 'Tap "Press CODE". The app presses CODE three times for you; the first three LEDs on the Control Unit light up.', action: 'code'},
    {text: 'Press the lane-change button on a controller. LEDs 2 to 5 light up one after another. Wait until the middle LED lights again.'},
    {text: 'Pull the controller\'s throttle until the car drives at the speed you want the pace car to go.'},
    {text: 'Press the lane-change button again. The pace car is programmed and drives into the pit lane.'}
  ]
};

const CODE_PRESSES = {ghost: 2, pace: 3};
const PRESS_DELAY = 600;  // milliseconds between button presses

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

@Component({
    templateUrl: 'ghost.page.html',
    styleUrls: ['ghost.page.scss'],
    standalone: false
})
export class GhostPage implements OnDestroy, OnInit {

  type: CarType = 'ghost';

  step = 0;

  pressing = false;
  pressed = false;

  qualifying: RaceOptions = null;
  race: RaceOptions = null;

  private subscription: Subscription;

  constructor(public cu: ControlUnitService, private settings: AppSettings, private logger: LoggingService) {}

  ngOnInit() {
    this.subscription = combineLatest([
      this.settings.getQualifyingSettings(),
      this.settings.getRaceSettings()
    ]).subscribe(([qualifying, race]) => {
      this.qualifying = qualifying;
      this.race = race;
    });
  }

  ngOnDestroy() {
    this.subscription.unsubscribe();
  }

  get steps() {
    return STEPS[this.type];
  }

  get presses() {
    return CODE_PRESSES[this.type];
  }

  get done() {
    return this.step >= this.steps.length;
  }

  onType() {
    this.restart();
  }

  restart() {
    this.step = 0;
    this.pressed = false;
  }

  next() {
    this.step = Math.min(this.steps.length, this.step + 1);
  }

  back() {
    this.step = Math.max(0, this.step - 1);
  }

  async pressCode() {
    const cu = this.cu.value;
    if (!cu || this.pressing) {
      return;
    }
    this.pressing = true;
    try {
      for (let i = 0; i < this.presses; ++i) {
        if (i) {
          await delay(PRESS_DELAY);
        }
        cu.trigger(ControlUnitButton.CODE);
      }
      this.logger.info('Pressed CODE ' + this.presses + ' times to program the ' + this.type + ' car');
      this.pressed = true;
      await delay(PRESS_DELAY);
      this.next();
    } finally {
      this.pressing = false;
    }
  }

  // sends the pace car out of the pit lane, or calls it back in
  togglePaceCar() {
    this.cu.value?.trigger(ControlUnitButton.PACE_CAR);
  }

  // whether the car is used in qualifying and races (free practice always has both)
  isUsed(mode: 'qualifying' | 'race') {
    const options = mode == 'race' ? this.race : this.qualifying;
    return !!(options && (this.type == 'ghost' ? options.auto : options.pace));
  }

  setUsed(mode: 'qualifying' | 'race', value: boolean) {
    const options = Object.assign(new RaceOptions(mode), mode == 'race' ? this.race : this.qualifying);
    if (this.type == 'ghost') {
      options.auto = value;
    } else {
      options.pace = value;
    }
    const save = mode == 'race' ? this.settings.setRaceSettings(options) : this.settings.setQualifyingSettings(options);
    save.catch(error => this.logger.error('Error saving ' + mode + ' settings', error));
  }
}
