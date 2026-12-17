import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';

import { IonicModule } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { RaceControlComponent } from './race-control.component';
import { StartlightComponent } from './startlight.component';

@NgModule({
  declarations: [
    RaceControlComponent,
    StartlightComponent
  ],
  exports: [
    RaceControlComponent
  ],
  imports: [
    CommonModule,
    IonicModule,
    TranslateModule
  ]
})
export class RaceControlModule {}
