import type { IMessage } from 'react-native-gifted-chat';
export type CallState = 'idle' | 'calling' | 'incoming' | 'connecting' | 'connected';
export type CallRef = { roomId: string; callUUID?: string | null };
export type CallEvents = {
  call_started: CallRef & {callUUID:string};
  call_accepted: CallRef;
  call_rejected: (CallRef & {missed?:boolean}) | undefined;
  disconnect: string;
  webrtc_offer: CallRef & {offer: RTCSessionDescriptionInit};
  webrtc_answer: CallRef & {answer: RTCSessionDescriptionInit};
  webrtc_ice_candidate: CallRef & {candidate: RTCIceCandidateInit};
};
export type ChatEvents = {
  message_save_failed: {roomId:string};
  connect: void;
  load_history: IMessage[];
  receive_message: IMessage;
  messages_read: {roomId?:string};
  update_online_users: string[];
  display_typing: {userId:string;isTyping:boolean};
  receive_more_history: IMessage[];
};
export type InviteParams = {
  callUUID?:string; autoAnswerCall?:boolean; autoRejectCall?:boolean;
  androidInvite?:boolean; webInvite?:boolean; expires?:number;
  isIncomingCall?:boolean; isVideoCall?:boolean|string; autoStartCall?:string;
};
export type Incoming = CallRef & {
  receiverUsername?:string; isVideo?:boolean|string; fromSocketId?:string;
};
