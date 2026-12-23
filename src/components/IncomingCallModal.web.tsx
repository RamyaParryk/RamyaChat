import React, {useEffect,useState} from 'react';
import {Modal,View,Text,Pressable,StyleSheet} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useNavigation, type NavigationProp} from '@react-navigation/native';
import {ring} from '../native/audio/tones';
import {useLanguage} from '../contexts/LanguageContext';
import {t} from '../utils/translator';
import type {Invite} from '../native/callBridge';
import {observeCalls,respond} from '../native/callBridge.web';

export default function IncomingCallModal({user}:{user:{username:string}}) {
  const [call,setCall] = useState<Invite>();
  const navigation = useNavigation<NavigationProp<{Chat:Record<string,unknown>}>>();
  useLanguage();
  useEffect(() => {
    setCall(undefined);
    if (user?.username) return observeCalls(user.username,setCall);
  },[user?.username]);
  useEffect(() => {
    if (!call) return;
    const title = document.title;
    document.title = '☎ '+call.callerName+' · RamyaChat';
    const sound = ring();
    return () => {
      document.title = title;
      sound?.dispose();
    };
  },[call]);
  if (!call) return null;

  const choose = (answer:boolean) => {
    const c = respond(call.callUUID,answer);
    if (!c) return;
    navigation.navigate('Chat',{user,roomId:c.roomId,callUUID:c.callUUID,expires:c.expires,
      chatPartner:{username:c.callerUsername,displayName:c.callerName,avatar:c.callerAvatar},
      webInvite:true,autoAnswerCall:true,isVideoCall:c.isVideo});
  };
  return <Modal transparent visible animationType="fade" onRequestClose={()=>choose(false)}>
    <View style={styles.overlay}>
      <View style={styles.card}>
        <Text style={styles.brand}>RamyaChat</Text>
        <View style={styles.disk}>
          <Ionicons name={call.isVideo?'videocam':'call'} color="#ad175e" size={38}/>
        </View>
        <Text style={styles.name} numberOfLines={2}>{call.callerName}</Text>
        <Text style={styles.id} numberOfLines={1}>@{call.callerUsername}</Text>
        <Text style={styles.kind} accessibilityLiveRegion="assertive">{t(call.isVideo?'callIncomingVideo':'callIncomingAudio')}</Text>
        <View style={styles.row}>
          {[false,true].map(answer=><Pressable key={String(answer)} accessibilityRole="button"
            onPress={()=>choose(answer)} style={({pressed})=>[styles.button,{backgroundColor:answer?'#067857':'#ba2939',opacity:pressed?0.75:1}]}>
            <Ionicons name={answer && call.isVideo?'videocam':'call'} size={20} color="white" style={answer?undefined:{transform:[{rotate:'135deg'}]}}/>
            <Text style={styles.label}>{t(answer ? 'answerCall' : 'declineCall')}</Text>
          </Pressable>)}
        </View>
      </View>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay:{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'rgba(15,19,35,.62)',padding:16},
  card:{width:'100%',maxWidth:394,borderRadius:28,padding:24,alignItems:'center',backgroundColor:'#fff'},
  brand:{fontWeight:'700',fontSize:15,color:'#ac155b'},
  disk:{width:86,height:86,borderRadius:43,backgroundColor:'#ffe7f2',alignItems:'center',justifyContent:'center',marginVertical:22},
  name:{color:'#171d34',textAlign:'center',fontSize:26,fontWeight:'700'},
  id:{color:'#686d81',fontSize:15,marginTop:5},
  kind:{color:'#343952',fontSize:17,marginVertical:20,textAlign:'center'},
  row:{flexDirection:'row',gap:12,width:'100%'},
  button:{flex:1,minHeight:54,padding:10,borderRadius:28,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  label:{color:'white',fontWeight:'700',fontSize:16,flexShrink:1,textAlign:'center'}
});
