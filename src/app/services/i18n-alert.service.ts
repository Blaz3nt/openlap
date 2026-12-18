import { Injectable } from '@angular/core';

import { AlertController } from '@ionic/angular';
import { AlertOptions } from '@ionic/core';

import { firstValueFrom } from 'rxjs';

import { TranslateService } from '@ngx-translate/core';

@Injectable({
  providedIn: 'root'
})
export class I18nAlertService {

  constructor(private alert: AlertController, private translate: TranslateService) {}
  
  // messageParams fill in placeholders such as {{name}} in the message
  async show(opts?: AlertOptions & {messageParams?: Object}) {
    if (opts) {
      opts = await this.translateAlertOptions(opts);
    }
    const alert = await this.alert.create(opts);
    return await alert.present();
  }

  private async translateAlertOptions(opts: AlertOptions & {messageParams?: Object}) {
    // TODO: opts.inputs
    const [header, subHeader, message, buttons] = await Promise.all([
      this.translateString(opts.header),
      this.translateString(opts.subHeader),
      this.translateString(opts.message as string, opts.messageParams),
      Promise.all((opts.buttons || []).map(button => {
        if (typeof button === 'string') {
          return this.translateString(button);
        } else {
          return this.translateString(button.text).then(text => {
            return Object.assign({}, button, {text: text});  
          });
        }
      }))
    ]);
    const result = Object.assign({}, opts, {
      header: header,
      subHeader: subHeader,
      message: message,
      buttons: buttons
    });
    delete result.messageParams;
    return result;
  }

  private translateString(key: string, params?: Object) {
    if (key) {
      return firstValueFrom(this.translate.get(key, params));
    } else {
      return Promise.resolve(key);
    }
  }
}
