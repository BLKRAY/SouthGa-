import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { ActionButton, palette } from './components';
import { supabase, supabaseUrl } from './lib/supabase';

export const bucket = 'watch-clips';
export const clipBase = `${supabaseUrl}/storage/v1/object/authenticated/${bucket}/`;
const formats: Record<string,string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v' };

export function ClipInput({ file, change, fail }: { file: File | null; change: (file: File | null) => void; fail: (error: string) => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) { setUrl(''); return; }
    const local = URL.createObjectURL(file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [file]);
  if (Platform.OS !== 'web') return null;
  return <View style={{gap:10, padding:14, backgroundColor:'#0a1321', borderRadius:16, borderColor:'#374862', borderWidth:1}}>
    <Text style={{color:'white',fontWeight:'800',fontSize:17}}>Photos or Files</Text>
    <Text style={{color:palette.silver,lineHeight:20}}>Choose Photo Library or Choose Files → Downloads. Up to 50 MB. H.264 MP4 plays on the most devices.</Text>
    <label style={{display:'block',position:'relative',padding:14,textAlign:'center',background:'#cf1736',borderRadius:12,color:'white',font:'bold 16px system-ui',cursor:'pointer'}}>
      {file ? 'Replace video' : 'Choose video'}
      <input type="file" accept="video/*,.mov,.mp4,.webm,.m4v" aria-label="Choose video from Photos or Files" style={{position:'absolute',inset:0,width:'100%',height:'100%',opacity:0,cursor:'pointer'}} onChange={event => {
        const f = event.target.files?.[0]; event.target.value = '';
        if (!f) return;
        if (!f.size || f.size > 52428800) return fail('Choose a nonempty video up to 50 MB. Trim long clips in Photos first.');
        if (!Object.hasOwn(formats, extension(f))) return fail('Choose an MP4, MOV, WebM or M4V video.');
        change(f);
      }}/>
    </label>
    {file && <><Text style={{color:palette.silver}}>{file.name} · {(file.size/1048576).toFixed(1)} MB</Text>
      {url && <video controls playsInline preload="metadata" src={url} style={{width:'100%',maxHeight:280,borderRadius:10}} onError={()=>fail('Preview unavailable. Try exporting as H.264 MP4.')}/>}
      <ActionButton label="Remove and use link" compact variant="quiet" onPress={()=>change(null)}/></>}
  </View>;
}
function extension(file: File) { return file.name.split('.').pop()!.toLowerCase(); }

export async function uploadClip(file: File, userId: string) {
  if (!supabase) throw new Error('Sign in again.');
  const ext = extension(file);
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const {error} = await supabase.storage.from(bucket).upload(path,file.slice(0,file.size,formats[ext]),{contentType:formats[ext]});
  if (error) throw error;
  return path;
}

export async function playableUrl(source: string) {
  if (!source.startsWith(clipBase)) return source;
  if (!supabase) throw new Error('Watch is offline.');
  const {data,error} = await supabase.storage.from(bucket).createSignedUrl(source.slice(clipBase.length),3600);
  if (error) throw error;
  return data.signedUrl;
}

export function ClipPlayer({ source, onPlay }: {source:string; onPlay:()=>void}) {
  const [url,setUrl] = useState('');
  const [failed,setFailed] = useState(false);
  const [attempt,retry] = useState(0);
  const played = React.useRef(false);
  useEffect(()=>{
    let active = true;
    playableUrl(source).then(link=>{if(active)setUrl(link);}).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[source,attempt]);
  if (failed) return <ActionButton label="Playback unavailable · Retry" onPress={()=>{setUrl('');setFailed(false);retry(n=>n+1);}}/>;
  if (!url) return <Text style={{color:palette.silver}}>Preparing video…</Text>;
  return <video playsInline controls preload="metadata" src={url} style={{width:'100%',maxHeight:'60vh',background:'black',borderRadius:18}} onError={()=>setFailed(true)} onPlay={()=>{if(!played.current){played.current=true;onPlay();}}}/>;
}
