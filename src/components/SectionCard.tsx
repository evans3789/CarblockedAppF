import React, {ReactNode} from 'react';
import {StyleSheet, Text, View} from 'react-native';

export function SectionCard({title, subtitle, accent, children}: {title: string; subtitle?: string; accent: string; children?: ReactNode;}) {
  return (
    <View style={styles.card}>
      <View style={[styles.accent, {backgroundColor: accent}]} />
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <View>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: '#FFFDFC', borderRadius: 24, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: '#E5E7EB'},
  accent: {width: 48, height: 6, borderRadius: 999, marginBottom: 12},
  title: {fontSize: 22, fontWeight: '800', color: '#1F2933'},
  subtitle: {color: '#52606D', marginTop: 6, marginBottom: 14, lineHeight: 20},
});
