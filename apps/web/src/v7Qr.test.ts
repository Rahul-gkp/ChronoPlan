import {describe,it,expect} from 'vitest';
import {publicQrPayload,qrMatrix,qrPath,qrSvg} from './v7Qr';
describe('local public timetable QR',()=>{
 const origin='https://example.invalid',base='/ChronoPlan/';
 const link=origin+base+'schedule/test-school/'+'a'.repeat(64);
 it('retains repository base path and exact enabled student URL',()=>{
  expect(publicQrPayload(link,origin,base)).toBe(link);
  expect(publicQrPayload(origin+base+'master-schedule/school/token',origin,base)).toContain('master-schedule');
 });
 it('refuses offsite, admin, board, query or credentials routes',()=>{
  for(const url of ['https://other.invalid'+base+'schedule/school/token',origin+base+'board/school/token',origin+base+'#studio',link+'?debug=1','https://user:pass@example.invalid'+base+'schedule/school/token'])expect(()=>publicQrPayload(url,origin,base)).toThrow();
 });
 it('builds a deterministic standards-shaped matrix and SVG with 4-module quiet zone',()=>{
  const matrix=qrMatrix(link),n=matrix.length;
  expect((n-17)%4).toBe(0);expect(matrix).toEqual(qrMatrix(link));expect(matrix.every(row=>row.length===n)).toBe(true);
  expect(matrix[0].slice(0,7)).toEqual(Array(7).fill(true));expect(matrix[3].slice(0,7)).toEqual([true,false,true,true,true,false,true]);
  expect(qrPath(matrix).size).toBe(n+8);expect(qrPath(matrix).d.startsWith('M4 4')).toBe(true);
  const svg=qrSvg(matrix);expect(svg).toContain('fill="#fff"');expect(svg).not.toContain(link);
 });
});
