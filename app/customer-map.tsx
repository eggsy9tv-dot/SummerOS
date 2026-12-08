import { useEffect,useRef,useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { googlePinUrl, isShippingPin, parseShippingPin, shippingPin, type ShippingPin } from "../src/customer-location";
const pinIcon=L.divIcon({className:"shipping-map-pin",html:'<span aria-hidden="true"></span>',iconSize:[28,36],iconAnchor:[14,36]});
const tileUrl=(import.meta.env as unknown as Record<string,string|undefined>).VITE_MAP_TILE_URL||"https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export function ShippingPinLink({pin}:{pin:unknown}){
 const url=googlePinUrl(pin);
 return url?<a className="rowbtn shipping-pin-link" href={url} target="_blank" rel="noopener noreferrer">Open delivery pin</a>:null;
}
export default function CustomerMap({pin,onChange,address}:{pin:ShippingPin|null;onChange:(p:ShippingPin|null)=>void;address:string}){
 const [opened,setOpened]=useState(false),[raw,setRaw]=useState(""),[error,setError]=useState("");
 const el=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null),marker=useRef<L.Marker|null>(null),latest=useRef(onChange),value=useRef(pin);
 latest.current=onChange;value.current=pin;
 useEffect(()=>{
  if(!opened||!el.current)return;
  const current=value.current;
  const instance=L.map(el.current,{scrollWheelZoom:false,zoomControl:true}).setView(current?[current.lat,current.lng]:[12.8797,121.774],current?17:6);
  map.current=instance;
  L.tileLayer(tileUrl,{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'}).addTo(instance);
  instance.on("click",(e:L.LeafletMouseEvent)=>{latest.current(shippingPin({lat:e.latlng.lat,lng:L.Util.wrapNum(e.latlng.lng,[-180,180])}));setError("")});
  const frame=requestAnimationFrame(()=>instance.invalidateSize());
  return()=>{cancelAnimationFrame(frame);instance.remove();map.current=null;marker.current=null};
 },[opened]);
 useEffect(()=>{
  if(!opened||!map.current)return;
  if(!isShippingPin(pin)){marker.current?.remove();marker.current=null;return}
  if(marker.current){marker.current.setLatLng([pin.lat,pin.lng]);}
  else{
   marker.current=L.marker([pin.lat,pin.lng],{icon:pinIcon,draggable:true,title:"Delivery pin"}).addTo(map.current);
   marker.current.on("dragend",()=>{const p=marker.current?.getLatLng();if(p)latest.current(shippingPin({lat:p.lat,lng:L.Util.wrapNum(p.lng,[-180,180])}))});
  }
 },[opened,pin]);
 const apply=()=>{const p=parseShippingPin(raw);if(!p){setError("Paste latitude, longitude or a full map link containing the exact coordinates. Short links must be opened first.");return}onChange(p);setError("");setRaw("");if(map.current)map.current.setView([p.lat,p.lng],17);else setOpened(true)};
 return <section className="shipping-map-section"><strong>Delivery location pin (optional)</strong><p className="helper">Pin the actual delivery entrance, not just the nearest street. The written shipping address is still required.</p>
 <div className="actions"><button className="btn" type="button" onClick={()=>setOpened(v=>!v)}>{opened?"Hide map":"Open map picker"}</button>{pin&&<button className="btn" type="button" onClick={()=>{onChange(null);setRaw("");setError("")}}>Clear pin</button>}</div>
 {opened&&<><p className="helper">Zoom and tap the map, then drag the marker to adjust. Map imagery is loaded from OpenStreetMap.</p><div ref={el} className="shipping-map" aria-label="Delivery location map"/><small><a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Report a map issue</a></small></>}
 <div className="field"><span>Paste exact coordinates or full map link</span><div className="shipping-map-input"><input className="input" value={raw} onChange={e=>setRaw(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();apply()}}} placeholder="14.123456, 121.123456"/><button type="button" className="btn" onClick={apply}>Use pin</button></div></div>
 {address.trim()&&<a className="rowbtn shipping-pin-link" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(address)} target="_blank" rel="noopener noreferrer">Search written address in Google Maps</a>}
 {error&&<p className="error" role="alert">{error}</p>}
 {pin?<div className="notice">Pin selected: {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)} <ShippingPinLink pin={pin}/></div>:<p className="helper">No pin selected. You can still save the written address.</p>}
 </section>;
}
