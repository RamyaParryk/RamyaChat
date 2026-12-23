import { useCallback, useState, useRef } from 'react';
import { Alert } from 'react-native';
import { t } from '../utils/translator';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from '../utils/api';
export function useFriends(user: { username: string }) {
  const queryId = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);

  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [selectedFriend, setSelectedFriend] = useState<any>(null);
  const fetchFriends = useCallback(async () => {
    try {
      const data = await apiClient.get(`/friends/${encodeURIComponent(user.username)}`);
      setFriends(data.friends || []);
      setPendingRequests(data.pendingRequests || []);
      setBlockedUsers(data.blockedUsers || []);
    } catch (error) {
      console.error('友達リスト取得エラー:', error);
    }
  }, [user.username]);

  useFocusEffect(
    useCallback(() => {
      fetchFriends();
    }, [fetchFriends]),
  );

  const sortedFriends = [...friends].sort((a, b) => {
    if (a.is_favorite === b.is_favorite) return 0;
    return a.is_favorite ? -1 : 1;
  });

  const toggleFavorite = async (friend: any) => {
    const newFavoriteStatus = !friend.is_favorite;
    setFriends((prev) =>
      prev.map((f) => (f.username === friend.username ? { ...f, is_favorite: newFavoriteStatus } : f)),
    );
    try {
      await apiClient.post('/toggle-favorite', {
        username: user.username,
        targetUsername: friend.username,
        isFavorite: newFavoriteStatus,
      });
    } catch (error) {
      fetchFriends();
    }
  };

  const handleSearch = async (text: string) => {
    const id = ++queryId.current;
    setSearchQuery(text);
    if (text.length === 0) return setSearchResults([]);
    try {
      const data = await apiClient.get(
        `/search-users?q=${encodeURIComponent(text)}&currentUsername=${encodeURIComponent(user.username)}`,
      );
      if (id === queryId.current) setSearchResults(data);
    } catch (error) {
      console.error('検索エラー:', error);
    }
  };

  const sendFriendRequest = async (targetUsername: string) => {
    try {
      await apiClient.post('/friend-request', { fromUsername: user.username, toUsername: targetUsername });
      Alert.alert(t('success') || '成功', t('requestSent') || 'リクエストを送信しました');
      queryId.current++;
      setSearchQuery('');
      setSearchResults([]);
    } catch (error) {
      console.error('リクエスト送信エラー:', error);
    }
  };

  const respondToRequest = async (targetUsername: string, action: 'accepted' | 'rejected') => {
    try {
      await apiClient.post('/friend-respond', {
        fromUsername: targetUsername,
        toUsername: user.username,
        action,
      });
      fetchFriends();
    } catch (error) {
      console.error('レスポンスエラー:', error);
    }
  };

  const manageFriend = async (
    action: 'deleted' | 'blocked' | 'unblocked',
    friendToUse: any = selectedFriend,
  ) => {
    if (!friendToUse) return;
    setIsMenuVisible(false);
    try {
      await apiClient.post('/friend-manage', {
        currentUsername: user.username,
        targetUsername: friendToUse.username,
        action,
      });
      fetchFriends();
    } catch (error) {}
  };
  return {
    searchQuery,
    searchResults,
    sortedFriends,
    pendingRequests,
    blockedUsers,
    isMenuVisible,
    setIsMenuVisible,
    selectedFriend,
    setSelectedFriend,
    toggleFavorite,
    handleSearch,
    sendFriendRequest,
    respondToRequest,
    manageFriend,
  };
}
