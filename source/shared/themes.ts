export const THEMES = [
  {id:'midnight-lime',name:'Midnight Lime',accent:'#c9f36a',light:false},
  {id:'royal-blue',name:'Royal Blue',accent:'#8ebaff',light:false},
  {id:'premium-gold',name:'Premium Gold',accent:'#edc66e',light:false},
  {id:'electric-purple',name:'Electric Purple',accent:'#c6a0ff',light:false},
  {id:'crimson-red',name:'Crimson Red',accent:'#ff929c',light:false},
  {id:'clean-light',name:'Clean Light',accent:'#185ac7',light:true},
] as const;
export function luminance(hex:string){
  if(!/^#[0-9a-f]{6}$/i.test(hex))throw new Error('Use a six-digit colour such as #185AC7.');
  const [r,g,b]=[1,3,5].map(i=>{const n=parseInt(hex.slice(i,i+2),16)/255;return n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4;});
  return 0.2126*r!+0.7152*g!+0.0722*b!;
}
export function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}
export function resolveTheme(preset:string,custom=''){
  const theme=THEMES.find(t=>t.id===preset);if(!theme)throw new Error('Choose a supported theme.');
  const accent=(custom||theme.accent).toLowerCase();luminance(accent);
  const surface=theme.light?'#ffffff':'#121714';
  if(contrast(accent,surface)<4.5)throw new Error('This accent is too close to the background. Choose a colour with at least 4.5:1 contrast.');
  const ink=contrast(accent,'#111111')>=contrast(accent,'#ffffff')?'#111111':'#ffffff';
  return {...theme,accent,ink,contrast:contrast(accent,surface)};
}
