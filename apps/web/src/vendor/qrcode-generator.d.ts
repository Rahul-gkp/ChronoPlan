/** Local MIT QR encoder (Kazuhiko Arase), upstream v1.4.4. */
interface Encoder {
  addData(value:string, mode?:'Byte'|'Numeric'|'Alphanumeric'|'Kanji'):void;
  make():void;
  getModuleCount():number;
  isDark(row:number,column:number):boolean;
}
declare const qrcode:(typeNumber:number,errorCorrectionLevel:'L'|'M'|'Q'|'H')=>Encoder;
export default qrcode;
