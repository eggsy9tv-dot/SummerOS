export type ShippingPin={lat:number;lng:number};
export function isShippingPin(v:unknown):v is ShippingPin {
 if(!v||typeof v!=="object")return false;
 const p=v as ShippingPin;
 return typeof p.lat==="number"&&typeof p.lng==="number"&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat>=-90&&p.lat<=90&&p.lng>=-180&&p.lng<=180;
}
export function shippingPin(v:unknown):ShippingPin|null {
 if(v===null||v===undefined)return null;
 if(!isShippingPin(v))throw Error("Choose a valid delivery pin.");
 return {lat:Number(v.lat.toFixed(6)),lng:Number(v.lng.toFixed(6))};
}
export function parseShippingPin(input:string):ShippingPin|null {
 const pair=(s:string)=>{const m=s.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);if(!m)return null;const p={lat:Number(m[1]),lng:Number(m[2])};return isShippingPin(p)?shippingPin(p):null};
 const direct=pair(input);if(direct)return direct;
 try{
  const u=new URL(input.trim());
  if(u.protocol!=="https:"||!["google.com","www.google.com","maps.google.com","google.com.ph","www.google.com.ph","www.openstreetmap.org","openstreetmap.org"].includes(u.hostname))return null;
  for(const key of ["query","q","destination"]){const p=pair(u.searchParams.get(key)||"");if(p)return p;}
  if(u.hostname.includes("openstreetmap.org"))return pair((u.searchParams.get("mlat")||"")+","+(u.searchParams.get("mlon")||""));
  const m=u.pathname.match(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)/);return m?pair(m[1]+","+m[2]):null;
 }catch{return null;}
}
export function googlePinUrl(v:unknown):string|null {
 return isShippingPin(v)?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(v.lat+","+v.lng):null;
}
