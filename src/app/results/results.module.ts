import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { IonicModule } from '@ionic/angular';

import { SharedModule } from '../shared';

import { LineChartComponent } from './line-chart.component';
import { ResultsListPage } from './results-list.page';
import { ResultsPage } from './results.page';

@NgModule({
  declarations: [
    LineChartComponent,
    ResultsListPage,
    ResultsPage
  ],
  exports: [
    LineChartComponent,
    ResultsListPage,
    ResultsPage
  ],
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RouterModule,
    SharedModule
  ]
})
export class ResultsModule {}
