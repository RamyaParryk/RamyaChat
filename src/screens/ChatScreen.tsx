import React, { useState, useCallback, useEffect } from 'react';
import {
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  Text,
  View,
  Image,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
  ActivityIndicator,
} from 'react-native';
import { GiftedChat, Bubble, Actions, MessageImage, InputToolbar } from 'react-native-gifted-chat';
import { t } from '../utils/translator';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../contexts/ThemeContext';
import { apiClient } from '../utils/api';
import { CameraView } from 'expo-camera';
import { AttachmentModal } from '../components/AttachmentModal';
import { AudioPlayer } from '../components/chat/AudioPlayer';
import { finishNative } from '../native/callBridge';
import { useChat } from '../hooks/useChat';
import { useChatCall } from '../hooks/useChatCall';
import { useAttachments } from '../hooks/useAttachments';
// @ts-ignore
export default function ChatScreen({ route, navigation }) {
  const { user, chatPartner, roomId } = route.params;
  const partner = chatPartner.username;
  const callUUID = route.params.callUUID;
  const key = JSON.stringify([user._id, user.username, partner, roomId]);
  const [result, setResult] = useState<{ key: string; id?: string }>();
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    apiClient.post('/v2/room', { partner, roomId }, user._id, controller.signal)
      .then(data => {
        if (typeof data?.roomId !== 'string' || !data.roomId || (roomId && roomId !== data.roomId))
          throw Error('Invalid room');
        if (active) setResult({key, id: data.roomId});
      })
      .catch(() => {
        if (active) {
          if (callUUID) finishNative(callUUID);
          setResult({key});
        }
      })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [key, partner, roomId, user._id, callUUID]);
  if (result?.key !== key) return <ActivityIndicator style={{flex:1}} />;
  if (!result.id) return <View style={{flex:1, alignItems:'center', justifyContent:'center'}}>
    <Text>{t('error')}</Text>
    <TouchableOpacity onPress={() => navigation.goBack()} style={{padding:20}}>
      <Text>{t('backButton')}</Text>
    </TouchableOpacity>
  </View>;
  return <RoomChat key={key} navigation={navigation}
    route={{...route, params:{...route.params,roomId:result.id}}} />;
}

type RoomProps = {
  route: {params: import('../types/events').InviteParams & {
    roomId:string; targetMessageId?:number | string | null;
    user: { _id:string; username:string; name?:string; avatar?:string };
    chatPartner: import('../services/callTypes').CallRequest['chatPartner'];
  }};
  navigation: {
    setParams(p:import('../types/events').InviteParams & {targetMessageId?:undefined}):void;
    setOptions(p:import('@react-navigation/native-stack').NativeStackNavigationOptions):void;
  };
};
function RoomChat({ route, navigation }: RoomProps) {
  const { theme } = useTheme();
  const { colors } = theme;

  const { user: rawUser, chatPartner, targetMessageId } = route.params;
  const user = React.useMemo(() => ({ ...rawUser, _id: rawUser.username }), [rawUser]);
  const roomId: string = route.params.roomId;

  const [blockedByMe, setBlockedByMe] = useState(false);
  const [blockedByPartner, setBlockedByPartner] = useState(false);
  const [isFriend, setIsFriend] = useState(true);

  const [isModalVisible, setIsModalVisible] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const {
    socket,
    messages,
    isPartnerOnline,
    isPartnerTyping,
    isLoadingEarlier,
    hasMoreMessages,
    isViewingSearch,
    onLoadEarlier,
    jumpToPresent,
    handleTyping,
    onSend,
  } = useChat(roomId, user, chatPartner, targetMessageId, navigation);
  const { startCall, active } = useChatCall(socket, roomId, user, chatPartner, route, navigation);
  const {
    recording,
    startRecording,
    stopRecording,
    isWebCameraVisible,
    setIsWebCameraVisible,
    cameraRef,
    cameraPermission,
    pickAndSendImage,
    takeAndSendPhoto,
    handleWebCameraCapture,
    pickAndSendFile,
    handleAttachmentPress,
    saveImageToGallery,
    isAttachmentModalVisible,
    setIsAttachmentModalVisible,
  } = useAttachments(socket, roomId, user, chatPartner);
  /* ======================== Header ======================== */
  useEffect(() => {
    if (!chatPartner) return;
    const isActuallyOnline = isPartnerOnline && !blockedByMe && !blockedByPartner && isFriend;

    navigation.setOptions({
      headerStyle: { backgroundColor: colors.card },
      headerTintColor: colors.primary,
      headerTitle: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Image
            source={{ uri: chatPartner.avatar || `${process.env.EXPO_PUBLIC_API_URL}/avatars/default.png` }}
            style={{ width: 36, height: 36, borderRadius: 18, marginRight: 10 }}
          />
          <View>
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: colors.text }}>
              {chatPartner.displayName}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={[
                  styles.onlineDot,
                  { backgroundColor: isActuallyOnline ? '#4CD964' : colors.secondaryText },
                ]}
              />
              <Text style={{ fontSize: 11, color: colors.secondaryText }}>
                {isActuallyOnline ? t('statusOnline') || 'Online' : t('statusOffline') || 'Offline'}
              </Text>
            </View>
          </View>
        </View>
      ),
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 10 }}>
          <TouchableOpacity
            disabled={active || !!recording}
            onPress={() => startCall(false)}
            style={{ padding: 8, marginLeft: 5 }}
          >
            <Ionicons name="call-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            disabled={active || !!recording}
            onPress={() => startCall(true)}
            style={{ padding: 8, marginLeft: 5 }}
          >
            <Ionicons name="videocam-outline" size={24} color={colors.primary} />
          </TouchableOpacity>
        </View>
      ),
    });
  }, [
    navigation,
    chatPartner,
    isPartnerOnline,
    blockedByMe,
    blockedByPartner,
    isFriend,
    colors,
    startCall,
    active,
    recording,
  ]);

  /* ======================== Block & Friend Check ======================== */
  useFocusEffect(
    useCallback(() => {
      apiClient
        .get(`/check-block?me=${user.username}&partner=${chatPartner.username}`)
        .then((data) => {
          setBlockedByMe(data.blockedByMe);
          setBlockedByPartner(data.blockedByPartner);
          setIsFriend(data.isFriend);
        })
        .catch((err) => console.error('ステータス確認エラー:', err));
    }, [user.username, chatPartner.username]),
  );

  /* ======================== UI ======================== */
  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      {hasMoreMessages && (
        <View style={{ position: 'absolute', top: 15, zIndex: 10, width: '100%', alignItems: 'center' }}>
          <TouchableOpacity
            style={{
              backgroundColor: colors.primary,
              borderRadius: 20,
              paddingHorizontal: 20,
              paddingVertical: 8,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.3,
              shadowRadius: 3,
              elevation: 5,
            }}
            onPress={onLoadEarlier}
            disabled={isLoadingEarlier}
          >
            {isLoadingEarlier ? (
              <ActivityIndicator color={colors.primaryText} size="small" />
            ) : (
              <Text style={{ color: colors.primaryText, fontWeight: 'bold' }}>
                {t('loadEarlierMessages') || '過去のメッセージを読み込む'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      <GiftedChat
        messages={messages}
        onSend={(msgs) => onSend(msgs)}
        user={user}
        messagesContainerStyle={{ backgroundColor: colors.background }}
        textInputProps={{
          placeholder: recording ? t('recordingStatus') || '🔴 録音中...' : t('chatPlaceholder'),
          placeholderTextColor: recording ? '#FF3B30' : colors.secondaryText,
          style: { color: recording ? '#FF3B30' : colors.text, flex: 1, paddingVertical: 10 },
          onChangeText: (text: string) => handleTyping(text),
          editable: !recording,
        }}
        renderAvatar={() => null}

        renderInputToolbar={(props) => {
          if (blockedByMe)
            return (
              <View
                style={{
                  padding: 15,
                  alignItems: 'center',
                  backgroundColor: colors.card,
                  borderTopWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ color: colors.secondaryText, fontWeight: 'bold' }}>
                  {t('cannotSendBlocked') || 'ブロック中のためメッセージを送れません'}
                </Text>
              </View>
            );
          return (
            <InputToolbar
              {...props}
              containerStyle={{ backgroundColor: colors.card, borderTopColor: colors.border }}
            />
          );
        }}

        renderActions={(props) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 5 }}>
            <Actions
              {...props}
              icon={() => <Ionicons name="add" size={26} color={colors.primary} />}
              onPressActionButton={handleAttachmentPress}
            />
            <TouchableOpacity
              disabled={active && !recording}
              onPress={recording ? stopRecording : startRecording}
              style={{ padding: 5, marginRight: 5 }}
            >
              <Ionicons
                name={recording ? 'stop-circle' : 'mic'}
                size={26}
                color={recording ? '#FF3B30' : colors.primary}
              />
            </TouchableOpacity>
          </View>
        )}

        renderBubble={(props) => {
          const isTarget = props.currentMessage && props.currentMessage._id === targetMessageId;
          return (
            <Bubble
              {...props}
              renderTicks={(currentMessage: any) => {
                if (currentMessage.user._id === user._id && currentMessage.isRead)
                  return <Text style={styles.readTicks}>{t('readStatus')}</Text>;
                return null;
              }}
              wrapperStyle={{
                right: {
                  backgroundColor: isTarget ? '#d4a373' : colors.chatBubbleSelf,
                  borderWidth: isTarget ? 2 : 0,
                  borderColor: '#fff',
                },
                left: {
                  backgroundColor: isTarget ? '#e9edc9' : colors.chatBubblePartner,
                  borderWidth: isTarget ? 2 : 0,
                  borderColor: colors.primary,
                },
              }}
              textStyle={{ right: { color: colors.primaryText }, left: { color: colors.text } }}
            />
          );
        }}

        renderMessageImage={(props) => {
          return (
            <TouchableOpacity
              onPress={() => {
                if (props.currentMessage && props.currentMessage.image) {
                  setSelectedImage(props.currentMessage.image);
                  setIsModalVisible(true);
                }
              }}
            >
              <MessageImage {...props} />
            </TouchableOpacity>
          );
        }}

        renderMessageAudio={(props) => {
          if (props.currentMessage && props.currentMessage.audio) {
            return (
              <AudioPlayer
                currentMessage={props.currentMessage}
                isMyMessage={props.currentMessage.user._id === user._id}
                colors={colors}
              />
            );
          }
          return null;
        }}

        renderCustomView={(props) => {
          const { file, fileName } = props.currentMessage as typeof props.currentMessage & {file?:string;fileName?:string};
          if (file) {
            const isMyMessage = props.currentMessage.user._id === user._id;
            return (
              <TouchableOpacity
                style={{ padding: 10, flexDirection: 'row', alignItems: 'center' }}
                onPress={() => Linking.openURL(file)}
              >
                <Ionicons
                  name="document-text"
                  size={32}
                  color={isMyMessage ? colors.primaryText : colors.primary}
                />
                <Text
                  style={{
                    marginLeft: 10,
                    color: isMyMessage ? colors.primaryText : colors.text,
                    textDecorationLine: 'underline',
                    flexShrink: 1,
                  }}
                >
                  {fileName || t('attachedFile')}
                </Text>
              </TouchableOpacity>
            );
          }
          return null;
        }}

        renderFooter={() => {
          if (!isPartnerTyping || blockedByMe || blockedByPartner || !isFriend) return null;
          return (
            <View style={styles.typingIndicatorContainer}>
              <Text style={[styles.typingIndicatorText, { color: colors.primary }]}>
                {t('typingIndicator').replace('%name%', chatPartner.displayName)}
              </Text>
            </View>
          );
        }}
      />

      {isViewingSearch && (
        <TouchableOpacity
          style={[styles.jumpToPresentButton, { backgroundColor: colors.card }]}
          onPress={jumpToPresent}
        >
          <Ionicons name="chevron-down-circle" size={48} color={colors.primary} />
        </TouchableOpacity>
      )}

      <AttachmentModal
        visible={isAttachmentModalVisible}
        onClose={() => setIsAttachmentModalVisible(false)}
        onSelectImage={() => {
          setIsAttachmentModalVisible(false);
          setTimeout(() => pickAndSendImage(), 300);
        }}
        onTakePhoto={() => {
          setIsAttachmentModalVisible(false);
          setTimeout(() => takeAndSendPhoto(), 300);
        }}
        onSelectFile={() => {
          setIsAttachmentModalVisible(false);
          setTimeout(() => pickAndSendFile(), 300);
        }}
      />

      <Modal
        visible={isModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsModalVisible(false)}>
          <View style={styles.modalContainer}>
            {selectedImage && (
              <Image source={{ uri: selectedImage }} style={styles.fullImage} resizeMode="contain" />
            )}
            <TouchableOpacity style={styles.closeButton} onPress={() => setIsModalVisible(false)}>
              <Ionicons name="close" size={30} color="#fff" />
            </TouchableOpacity>
            {selectedImage && (
              <TouchableOpacity
                style={[styles.closeButton, { right: 80 }]}
                onPress={() => saveImageToGallery(selectedImage)}
              >
                <Ionicons name="download-outline" size={30} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <Modal
        visible={isWebCameraVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setIsWebCameraVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {isWebCameraVisible && cameraPermission?.granted && (
            <CameraView ref={cameraRef} style={{ flex: 1 }} facing="front">
              <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 40 }}>
                <TouchableOpacity
                  onPress={handleWebCameraCapture}
                  style={{
                    width: 70,
                    height: 70,
                    borderRadius: 35,
                    backgroundColor: 'rgba(255,255,255,0.3)',
                    borderWidth: 4,
                    borderColor: '#fff',
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: '#fff' }} />
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => setIsWebCameraVisible(false)}
                style={{ position: 'absolute', top: 40, right: 20 }}
              >
                <Ionicons name="close-circle" size={40} color="#fff" />
              </TouchableOpacity>
            </CameraView>
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  readTicks: { fontSize: 10, color: '#aaa', marginRight: 5, marginBottom: 3, alignSelf: 'flex-end' },
  onlineDot: { width: 8, height: 8, borderRadius: 4, marginRight: 5 },
  typingIndicatorContainer: { padding: 8, marginLeft: 15, marginBottom: 5 },
  typingIndicatorText: { fontSize: 13, fontWeight: 'bold', fontStyle: 'italic' },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: { width: '100%', height: '100%' },
  closeButton: {
    position: 'absolute',
    top: 50,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  jumpToPresentButton: {
    position: 'absolute',
    right: 20,
    bottom: 80,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 5,
    zIndex: 99999,
  },
});
