import React, { useState } from 'react';
import { Platform, Modal, View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { t } from '../../utils/translator';
import { useCallSession, type SessionProps } from '../../hooks/useCallSession';
import { Video } from './Video';
export default function CallModal(props: SessionProps) {
  const { callStatus, rejectCall, acceptCall, localStream, remoteStream, isVideoCall } = useCallSession(props);
  const { chatPartner } = props.request;
  const [mini, minimize] = useState(false);
  if (callStatus === 'idle') return null;
  const restore = (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={t('restoreCall')}
      onPress={() => minimize(false)}
      style={styles.pill}
    >
      <Ionicons name={isVideoCall ? 'videocam' : 'call'} color="white" size={20} />
      <Text numberOfLines={1} style={{ color: 'white', flexShrink: 1 }}>
        {t('callConnected')} · {chatPartner.displayName}
      </Text>
    </TouchableOpacity>
  );
  const content = (
    <View style={[styles.callContainer, { backgroundColor: '#000000' }]}>
      <View style={styles.callHeader}>
        <Image
          source={{ uri: chatPartner.avatar || `${process.env.EXPO_PUBLIC_API_URL}/avatars/default.png` }}
          style={styles.callAvatar}
        />
        <Text style={styles.callName}>{chatPartner.displayName}</Text>
        <Text style={styles.callSubText}>
          {callStatus === 'connecting' && t('callConnecting')}
          {callStatus === 'calling' && (t('callCalling') || '発信中...')}
          {callStatus === 'incoming' &&
            (isVideoCall
              ? t('callIncomingVideo') || 'ビデオ通話の着信'
              : t('callIncomingAudio') || '音声通話の着信')}
          {callStatus === 'connected' && (t('callConnected') || '通話中')}
        </Text>
      </View>

      <View style={styles.videoArea}>
        {callStatus === 'connected' && (
          <>
            {remoteStream && (
              <Video
                stream={remoteStream}
                style={{ width: '100%', height: '100%' }}
                isVideoCall={isVideoCall}
              />
            )}
            {localStream && (
              <Video
                stream={localStream}
                style={{
                  width: 120,
                  height: 160,
                  position: 'absolute',
                  top: 60,
                  right: 20,
                  borderRadius: 12,
                  muted: true,
                }}
                isVideoCall={isVideoCall}
              />
            )}
          </>
        )}
      </View>

      <View style={styles.callFooter}>
        {callStatus === 'incoming' ? (
          <View style={styles.buttonRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('declineCall')}
              onPress={rejectCall}
              style={[styles.circleButton, { backgroundColor: '#FF3B30' }]}
            >
              <MaterialIcons name="call-end" size={32} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('answerCall')}
              onPress={() => void acceptCall()}
              style={[styles.circleButton, { backgroundColor: '#4CD964' }]}
            >
              <Ionicons name="call" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('endCall')}
            onPress={rejectCall}
            style={[styles.circleButton, { backgroundColor: '#FF3B30' }]}
          >
            <MaterialIcons name="call-end" size={32} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {callStatus === 'connected' && (
        <TouchableOpacity
          style={styles.reduce}
          accessibilityRole="button"
          accessibilityLabel={t('minimizeCall')}
          onPress={() => minimize(true)}
        >
          <Ionicons name="chevron-down" size={32} color="white" />
        </TouchableOpacity>
      )}
    </View>
  );
  if (Platform.OS === 'web')
    return (
      <>
        <View
          style={mini ? styles.hidden : styles.overlay}
          pointerEvents={mini ? 'none' : 'auto'}
          aria-hidden={mini}
        >
          {content}
        </View>
        {mini && restore}
      </>
    );
  if (mini) return restore;
  return (
    <Modal visible onRequestClose={() => (callStatus === 'connected' ? minimize(true) : rejectCall())}>
      {content}
    </Modal>
  );
}
const styles = StyleSheet.create({
  hidden: { position: 'absolute', height: 1, width: 1, opacity: 0, overflow: 'hidden' },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 200000 },
  reduce: {
    position: 'absolute',
    left: 16,
    top: 50,
    padding: 10,
    zIndex: 20,
    backgroundColor: '#222b',
    borderRadius: 28,
  },
  pill: {
    position: 'absolute',
    right: 12,
    bottom: 98,
    maxWidth: '80%',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#097453',
    borderRadius: 28,
    zIndex: 200000,
    elevation: 12,
  },
  callContainer: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 80,
    paddingBottom: 60,
  },
  callHeader: { alignItems: 'center', zIndex: 10 },
  callAvatar: { width: 110, height: 110, borderRadius: 55, marginBottom: 20 },
  callName: { fontSize: 24, fontWeight: 'bold', color: '#fff', marginBottom: 8 },
  callSubText: { fontSize: 16, color: '#aaa' },
  videoArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callFooter: { width: '100%', alignItems: 'center', zIndex: 10 },
  buttonRow: { flexDirection: 'row', width: '60%', justifyContent: 'space-around' },
  circleButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
});
