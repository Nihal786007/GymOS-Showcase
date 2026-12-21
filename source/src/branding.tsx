import {resolveTheme} from '../shared/themes.ts';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {DEFAULT_BUSINESS,formatBusinessMoney,type BusinessSettings} from '../shared/business.ts';
const Context=createContext({brand:DEFAULT_BUSINESS,setBrand:(_brand:BusinessSettings)=>{}});
export function BrandProvider({children}:{children:ReactNode}){const [brand,setBrand]=useState(DEFAULT_BUSINESS);useEffect(()=>{fetch('/api/branding',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error();return r.json();}).then(value=>setBrand(old=>({...old,...value}))).catch(()=>{});},[]);useEffect(()=>{try{const theme=resolveTheme(brand.theme_preset,brand.accent_color);const root=document.documentElement;root.dataset.theme=theme.id;root.style.setProperty('--lime',theme.accent);root.style.setProperty('--accent-ink',theme.ink);}catch{}},[brand.theme_preset,brand.accent_color]);useEffect(()=>{document.title=brand.gym_name+' · GymOS Manager';},[brand.gym_name]);return <Context.Provider value={{brand,setBrand}}>{children}</Context.Provider>;}
export const useBrand=()=>useContext(Context);
export function useMoney(){const {brand}=useBrand();return (minor=0)=>formatBusinessMoney(minor,brand.currency);}
export function GymLogo(){const {brand}=useBrand();return brand.logo_data_url?<img className="gym-logo" src={brand.logo_data_url} alt={brand.gym_name+' logo'}/>:<div className="brand-mark" aria-hidden="true">{brand.gym_name.trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase()}</div>;}
export function PrintBrand(){const {brand}=useBrand();return <header className="print-brand"><GymLogo/><h1>{brand.gym_name}</h1>{brand.tagline&&<p>{brand.tagline}</p>}<p>{brand.address}</p><p>{[brand.phone,brand.email].filter(Boolean).join(' · ')}</p></header>;}
