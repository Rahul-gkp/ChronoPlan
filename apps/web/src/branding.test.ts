import {describe,it,expect} from 'vitest';
import {safeBranding,validLogo,brandingStyle,BRAND_ACCENTS,BRAND_LOGO_LIMIT,validateBrandName} from './branding';
import {campusClock} from './CampusHero';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/kr0AAAAASUVORK5CYII=';
function luminance(hex:string){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722}
const contrast=(a:string,b:string)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
describe('safe organisation branding',()=>{
 it('only renders allowlisted display values',()=>{expect(safeBranding({appName:' Campus ',logo:png,accent:'#1D4ED8',secret:'private'})).toEqual({appName:'Campus',logo:png,accent:'#1D4ED8'});expect(safeBranding({appName:'x\nscript',accent:'url(https://example.invalid)',logo:'https://example.invalid/logo.png'})).toEqual({});expect(safeBranding({appName:'x'.repeat(65)})).toEqual({});expect(validateBrandName('x'.repeat(65))).toBe(false)});
 it('rejects SVG, huge logos, wrong signatures and non-data URLs',()=>{expect(validLogo(png)).toBe(true);expect(validLogo('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);expect(validLogo('data:image/png;base64,PHN2Zz4=')).toBe(false);expect(validLogo('data:image/png;base64,'+'A'.repeat(BRAND_LOGO_LIMIT))).toBe(false)});
 it('supplies only validated CSS variables and maintains accessible color contrast',()=>{expect(brandingStyle({accent:'#1D4ED8'})).toMatchObject({'--cp-brand-primary':'#1D4ED8'});expect(brandingStyle({accent:'#fff'})).toBeUndefined();for(const c of BRAND_ACCENTS){expect(contrast(c.value,'#FFFFFF')).toBeGreaterThanOrEqual(4.5);expect(contrast(c.hover,'#FFFFFF')).toBeGreaterThanOrEqual(4.5);expect(contrast(c.dark,'#1E2435')).toBeGreaterThanOrEqual(4.5);expect(contrast(c.dark,c.darkSoft)).toBeGreaterThanOrEqual(4.5);expect(contrast(c.value,c.light)).toBeGreaterThanOrEqual(4.5)}});
});
describe('live campus clock',()=>{
 it.each([['06:52:00','sunrise'],['11:30:00','day'],['17:42:00','dusk'],['23:15:00','night'],['01:03:00','night']] as const)('maps local %s to %s', (time,phase)=>{const x=campusClock(Date.parse('2027-01-04T'+time+'+05:30'),'Asia/Kolkata');expect(x.phase).toBe(phase);expect(x.zoneLabel).toBe('IST')});
 it('uses requested zone and includes seconds, independent of UTC date',()=>{let x=campusClock(Date.parse('2027-01-04T01:48:24Z'),'Asia/Kolkata');expect(x.time).toBe('07:18:24');expect(x.period).toBe('AM');let y=campusClock(Date.parse('2027-01-04T18:09:59Z'),'Asia/Kolkata');expect(y.period).toBe('PM');expect(y.time).toBe('11:39:59');expect(campusClock(Date.parse('2027-01-04T18:09:59Z'),'UTC').time).toBe('06:09:59')});
});
