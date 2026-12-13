import {useEffect,useState} from 'react';
import {View,Text,TextInput,Pressable,Image,ActivityIndicator,StyleSheet,Platform,StatusBar} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as SecureStore from 'expo-secure-store';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as Crypto from 'expo-crypto';
import {useVideoPlayer,VideoView} from 'expo-video';

const API=process.env.EXPO_PUBLIC_API_URL;
const SIZES=[['1080p','1920'],['2K','2560'],['4K','3840'],['6K','6144']];

async function deviceId(){
  if(Platform.OS==='android')return Application.getAndroidId();
  let id=await SecureStore.getItemAsync('device');
  if(!id){id=Crypto.randomUUID();await SecureStore.setItemAsync('device',id)}
  return id;
}
async function activate(key){
  const r=await fetch(API+'/activate',{method:'POST',body:JSON.stringify({key,device:await deviceId(),model:Device.modelName})});
  const d=await r.json();
  if(!r.ok)throw Object.assign(new Error(d.error),{status:r.status});
  await SecureStore.setItemAsync('key',d.key);
  return d;
}
function Clip({uri}){
  const player=useVideoPlayer(uri);
  return <VideoView player={player} style={s.fill} contentFit="contain" nativeControls/>;
}
const Button=({label,onPress,off})=>(
  <Pressable accessibilityRole="button" disabled={off} onPress={onPress} style={({pressed})=>[s.cta,(off||pressed)&&{opacity:.45}]}>
    <Text style={s.ctaText}>{label}</Text>
  </Pressable>
);
function Main(){
  const [session,setSession]=useState(null),[input,setInput]=useState(''),[loading,setLoading]=useState(true);
  const [media,setMedia]=useState(null),[size,setSize]=useState('1080p'),[busy,setBusy]=useState(''),[msg,setMsg]=useState('');

  async function unlock(key){
    setLoading(true);setMsg('');
    try{setSession(await activate(key))}
    catch(e){setSession(null);setInput(key);setMsg(e.status?e.message:'Cannot reach the server. Check your internet and try again.')}
    setLoading(false);
  }
  useEffect(()=>{SecureStore.getItemAsync('key').then(k=>k?unlock(k):setLoading(false))},[]);

  async function pick(type){
    const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:[type==='image'?'images':'videos'],quality:.95});
    if(!r.canceled){setMedia({type,uri:r.assets[0].uri});setMsg('')}
  }
  async function enhance(){
    setMsg('');
    try{
      const perm=await MediaLibrary.requestPermissionsAsync(true);
      if(!perm.granted)throw new Error('Allow photo access in Settings to save your result.');
      const headers={'x-key':session.key,'x-device':await deviceId()};
      setBusy('Uploading');
      const up=await FileSystem.uploadAsync(`${API}/upscale?type=${media.type}&target=${size.toLowerCase()}`,media.uri,{httpMethod:'POST',headers,uploadType:FileSystem.FileSystemUploadType.BINARY_CONTENT});
      const {id,error}=JSON.parse(up.body);
      if(up.status===401){setSession(null);throw new Error(error)}
      if(!id)throw new Error(error);
      setBusy('Enhancing');
      for(;;){
        await new Promise(done=>setTimeout(done,3000));
        const j=await(await fetch(`${API}/job/${id}`,{headers})).json();
        if(j.state==='done')break;
        if(j.state!=='working')throw new Error(j.error);
      }
      setBusy('Saving');
      const file=`${FileSystem.cacheDirectory}furious-${id}.${media.type==='image'?'jpg':'mp4'}`;
      const dl=await FileSystem.downloadAsync(`${API}/result/${id}`,file,{headers});
      if(dl.status!==200)throw new Error('Download failed. Try again.');
      await MediaLibrary.saveToLibraryAsync(file);
      setMsg(`Saved to your gallery in ${size}`);
    }catch(e){setMsg(e.message)}
    setBusy('');
  }

  if(loading)return <View style={[s.screen,s.center]}><ActivityIndicator color="#3CF2FF"/></View>;
  if(!session)return (
    <SafeAreaView style={[s.screen,{justifyContent:'center'}]}>
      <Text style={s.title}>Furious HD Maker</Text>
      <Text style={s.muted}>Enter the access key from your admin.</Text>
      <TextInput value={input} onChangeText={setInput} autoCapitalize="characters" autoCorrect={false} placeholder="FHD-XXXX-XXXX-XXXX-XXXX" placeholderTextColor="#56617D" style={s.input}/>
      <Button label="Unlock" off={!input.trim()} onPress={()=>unlock(input.trim())}/>
      <Text style={s.msg}>{msg}</Text>
    </SafeAreaView>
  );
  return (
    <SafeAreaView style={s.screen}>
      <Text style={s.title}>Furious HD Maker</Text>
      <Text style={s.muted}>{session.expires?'Key active until '+new Date(session.expires).toLocaleDateString():'Lifetime key'}</Text>
      <View style={s.row}>{['image','video'].map(t=>(
        <Pressable key={t} disabled={!!busy} onPress={()=>pick(t)} style={[s.chip,media?.type===t&&s.on]}>
          <Text style={s.big}>{t==='image'?'Image':'Video'}</Text>
        </Pressable>))}
      </View>
      <View style={s.stage}>
        {!media?<Text style={s.muted}>Choose a photo or video to enhance</Text>
          :media.type==='image'?<Image source={{uri:media.uri}} style={s.fill} resizeMode="contain"/>:<Clip key={media.uri} uri={media.uri}/>}
        {[s.tl,s.tr,s.bl,s.br].map((c,i)=><View key={i} pointerEvents="none" style={[s.corner,c]}/>)}
      </View>
      <View style={s.row}>{SIZES.map(([n,px])=>(
        <Pressable key={n} disabled={!!busy} onPress={()=>setSize(n)} style={[s.chip,size===n&&s.on]}>
          <Text style={s.big}>{n}</Text><Text style={s.small}>{px}px</Text>
        </Pressable>))}
      </View>
      <Button label={busy?busy+'…':'Enhance and Save'} off={!media||!!busy} onPress={enhance}/>
      <Text style={s.msg} accessibilityLiveRegion="polite">{msg}</Text>
    </SafeAreaView>
  );
}
export default function App(){return <SafeAreaProvider><StatusBar barStyle="light-content"/><Main/></SafeAreaProvider>}

const s=StyleSheet.create({
  screen:{flex:1,backgroundColor:'#05060A',paddingHorizontal:18},center:{justifyContent:'center',alignItems:'center'},
  title:{color:'#EAF2FF',fontSize:28,fontWeight:'900',fontStyle:'italic',marginTop:12},
  muted:{color:'#7C88A6',marginTop:4},
  row:{flexDirection:'row',gap:8,marginVertical:12},
  chip:{flex:1,alignItems:'center',paddingVertical:13,borderRadius:10,borderWidth:1,borderColor:'#222A40',backgroundColor:'#10131C'},
  on:{borderColor:'#3CF2FF',backgroundColor:'#0C2633'},
  big:{color:'#EAF2FF',fontSize:17,fontWeight:'800'},small:{color:'#7C88A6',fontSize:11},
  stage:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#0A0C13',padding:8},fill:{width:'100%',height:'100%'},
  corner:{position:'absolute',width:24,height:24,borderColor:'#3CF2FF'},
  tl:{top:0,left:0,borderTopWidth:2,borderLeftWidth:2},tr:{top:0,right:0,borderTopWidth:2,borderRightWidth:2},
  bl:{bottom:0,left:0,borderBottomWidth:2,borderLeftWidth:2},br:{bottom:0,right:0,borderBottomWidth:2,borderRightWidth:2},
  input:{color:'#EAF2FF',borderWidth:1,borderColor:'#222A40',backgroundColor:'#10131C',borderRadius:10,padding:15,marginVertical:16},
  cta:{backgroundColor:'#3CF2FF',borderRadius:12,padding:17,alignItems:'center'},ctaText:{color:'#05060A',fontSize:17,fontWeight:'900'},
  msg:{color:'#B7A8FF',minHeight:40,textAlign:'center',paddingTop:8},
});
