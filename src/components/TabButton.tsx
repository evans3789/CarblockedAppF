import React from 'react';
import {Pressable, StyleSheet, Text} from 'react-native';

export function TabButton({label, active, onPress}: {label: string; active: boolean; onPress: () => void}) {
  return (
    <Pressable style={[styles.button, active ? styles.buttonActive : null]} onPress={onPress}>
      <Text style={[styles.label, active ? styles.labelActive : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {backgroundColor: '#E8ECF1', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, marginRight: 8, marginBottom: 8},
  buttonActive: {backgroundColor: '#1D3557'},
  label: {color: '#52606D', fontWeight: '700'},
  labelActive: {color: '#FFFFFF'},
});
