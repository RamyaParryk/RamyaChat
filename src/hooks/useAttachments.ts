import { useState, useEffect, useRef } from 'react';
import { Platform, Alert } from 'react-native';
import type { Socket } from 'socket.io-client';
import { upload } from '../services/uploadService';
import { sendError } from '../services/sendError';
import { t } from '../utils/translator';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system/legacy';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useVoiceRecorder } from './useVoiceRecorder';

export function useAttachments(socket: Socket, roomId: string, user: any, chatPartner: any) {
  const [isAttachmentModalVisible, setIsAttachmentModalVisible] = useState(false);
  const [isWebCameraVisible, setIsWebCameraVisible] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function send(kind: 'image' | 'audio' | 'file', uri: string, name: string, type: string) {
    try {
      const fields = await upload(kind, uri, name, type);
      if (!alive.current) return;
      if (!socket.connected) throw Error('Offline');
      socket.emit('send_message', {
        _id: Math.random().toString(36).slice(2),
        text: '',
        createdAt: new Date(),
        user,
        roomId,
        isRead: false,
        receiverId: chatPartner.username,
        ...fields,
      });
    } catch {
      if (alive.current) sendError();
    }
  }
  const uploadAndSendAudio = (uri: string) => send('audio', uri, 'voice_message.m4a', 'audio/m4a');
  const uploadAndSendMessage = (uri: string) => send('image', uri, 'chat.jpg', 'image/jpeg');
  const uploadAndSendFile = (uri: string, name: string, type: string) => send('file', uri, name, type);
  const { recording, startRecording, stopRecording } = useVoiceRecorder(roomId, uploadAndSendAudio);

  const pickAndSendImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!result.canceled && result.assets && result.assets.length > 0)
      uploadAndSendMessage(result.assets[0].uri);
  };

  const takeAndSendPhoto = async () => {
    if (Platform.OS === 'web') {
      if (!cameraPermission?.granted) {
        const perm = await requestCameraPermission();
        if (!perm.granted) {
          Alert.alert(t('error'), t('cameraPermissionRequired') || 'カメラの許可が必要です');
          return;
        }
      }
      setIsWebCameraVisible(true);
    } else {
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      if (permissionResult.granted === false) {
        Alert.alert(t('error'), t('cameraPermissionRequired'));
        return;
      }
      let result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.7,
      });
      if (!result.canceled && result.assets && result.assets.length > 0)
        uploadAndSendMessage(result.assets[0].uri);
    }
  };

  const handleWebCameraCapture = async () => {
    if (cameraRef.current) {
      const photo = await cameraRef.current.takePictureAsync();
      setIsWebCameraVisible(false);
      if (photo && photo.uri) uploadAndSendMessage(photo.uri);
    }
  };

  const pickAndSendFile = async () => {
    let result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      const asset = result.assets[0];
      uploadAndSendFile(asset.uri, asset.name, asset.mimeType || 'application/octet-stream');
    }
  };

  const handleAttachmentPress = () => setIsAttachmentModalVisible(true);

  const saveImageToGallery = async (imageUrl: string) => {
    if (Platform.OS === 'web') {
      window.alert(t('saveImageOnWebInstruction'));
      return;
    }
    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(t('error'), t('mediaLibraryPermissionRequired'));
      return;
    }
    try {
      // @ts-ignore
      const fileUri = FileSystem.cacheDirectory + 'temp.jpg';
      const { uri } = await FileSystem.downloadAsync(imageUrl, fileUri);
      await MediaLibrary.createAssetAsync(uri);
      Alert.alert(t('success'), t('imageSavedSuccess'));
    } catch (error) {
      Alert.alert(t('error'), t('imageSavedError'));
    }
  };

  return {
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
  };
}
