// Pick a photo from the camera or the gallery (same as the web's "choose file",
// which on phones also offers the camera). Resolves to an image asset or null.
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

async function fromCamera(options) {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Please allow camera access to take a photo.');
    return null;
  }
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, ...options });
  return res.canceled ? null : res.assets?.[0] || null;
}

async function fromGallery(options) {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Please allow access to your photos.');
    return null;
  }
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, ...options });
  return res.canceled ? null : res.assets?.[0] || null;
}

// options: passed to the picker, e.g. { allowsEditing: true, aspect: [1, 1] }
export function pickPhoto(title = 'Add a photo', options = {}) {
  return new Promise((resolve) => {
    Alert.alert(title, undefined, [
      { text: 'Take photo', onPress: () => fromCamera(options).then(resolve, () => resolve(null)) },
      { text: 'Choose from gallery', onPress: () => fromGallery(options).then(resolve, () => resolve(null)) },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

// Normalises a picked asset into the { uri, name, type } shape FormData expects.
export function assetToFile(asset, fallbackName = 'photo.jpg') {
  const type = asset.mimeType || 'image/jpeg';
  const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
  const name = asset.fileName || fallbackName.replace(/\.\w+$/, `.${ext}`);
  return { uri: asset.uri, name, type };
}
