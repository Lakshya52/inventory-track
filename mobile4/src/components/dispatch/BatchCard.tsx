import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { StatusPill } from '@/components/common/Primitives';

export interface BatchCardProps {
  id: string;
  summary: string;
  meta: string;
  count: string;
  onPress: () => void;
}

export function BatchCard({
  id,
  summary,
  meta,
  count,
  onPress,
}: BatchCardProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View details for batch ${id}`}
      className="rounded-2xl border border-[#e6e9f2] bg-canvas p-4 shadow-sm">
      <View className="flex-row items-center justify-between">
        <Text className="flex-1 pr-3 text-lg font-lexend-bold text-brand">{id}</Text>
        <StatusPill>{count}</StatusPill>
      </View>
      <Text className="mt-3 text-sm font-lexend-semibold leading-5 text-ink">{summary}</Text>
      <View className="mt-3 flex-row items-center justify-between">
        <Text className="text-xs font-lexend text-muted">{meta}</Text>
        <View className="flex-row items-center gap-1">
          <Text className="text-xs font-lexend-semibold text-[#0b8c6f]">View details</Text>
          <ChevronRight size={14} color="#0b8c6f" />
        </View>
      </View>
    </Pressable>
  );
}
