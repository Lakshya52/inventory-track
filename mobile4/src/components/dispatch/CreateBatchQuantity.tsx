import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Minus, Plus } from 'lucide-react-native';

import { ScreenTitle, SectionHeading } from '@/components/common/Primitives';
import { useAppData } from '@/contexts/AppDataContext';
import { useBatchCreation } from '@/contexts/BatchCreationContext';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import type { Product } from '@/types/domain';
import { WorkflowShell } from './WorkflowShell';
import { BatchStepper } from './BatchStepper';
import { StepActions } from './StepActions';

function NumberField({
  label,
  value,
  onChange,
  unit = '',
  showStepper = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  showStepper?: boolean;
}) {
  // Keep the raw text while editing so the field can be emptied and decimals
  // can be typed; the numeric value is committed on every valid change.
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const handleChange = (text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
    setDraft(cleaned);
    const parsed = Number(cleaned);
    onChange(Number.isFinite(parsed) ? parsed : 0);
  };

  const handleBlur = () => {
    setFocused(false);
    const normalized = String(Number(draft) || 0);
    setDraft(normalized);
    onChange(Number(draft) || 0);
  };

  const handleStep = (delta: number) => {
    const next = Math.max(0, (Number(draft) || 0) + delta);
    setDraft(String(next));
    onChange(next);
  };

  const atZero = (Number(draft) || 0) <= 0;

  return (
    <View className="flex-1">
      <Text className="text-[10px] font-lexend-semibold text-ink">{label}</Text>
      <View
        style={{
          borderWidth: 1,
          borderColor: focused ? '#0ba178' : '#dfe3ee',
          backgroundColor: showStepper ? '#ffffff' : '#f1f2f8',
        }}
        className={`mt-1 h-10 flex-row items-center rounded-lg ${
          showStepper ? 'overflow-hidden' : 'px-3'
        }`}>
        {showStepper ? (
          <Pressable
            onPress={() => handleStep(-1)}
            disabled={atZero}
            accessibilityLabel={`Decrease ${label}`}
            className={`h-10 w-10 items-center justify-center border-r border-[#e6e9f2] bg-white ${
              atZero ? 'opacity-40' : ''
            }`}>
            <Minus size={15} color="#0b218c" />
          </Pressable>
        ) : null}
        <TextInput
          value={draft}
          onChangeText={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          keyboardType="decimal-pad"
          selectTextOnFocus
          underlineColorAndroid="transparent"
          style={{
            flex: 1,
            outlineWidth: 0,
            backgroundColor: showStepper ? '#f1f2f8' : 'transparent',
          }}
          className={`font-lexend outline-0 text-sm text-ink ${showStepper ? 'text-center' : ''}`}
        />
        {showStepper ? (
          <Pressable
            onPress={() => handleStep(1)}
            accessibilityLabel={`Increase ${label}`}
            className="h-10 w-10 items-center justify-center border-l border-[#e6e9f2] bg-white">
            <Plus size={15} color="#0b218c" />
          </Pressable>
        ) : null}
        {!showStepper && unit ? <Text className="ml-2 text-xs font-lexend text-muted">{unit}</Text> : null}
      </View>
    </View>
  );
}

export function CreateBatchQuantity() {
  const { items, updateItem } = useBatchCreation();
  const { refresh, uoms } = useAppData();
  const { refreshing, refresh: onRefresh } = usePullRefresh(refresh);

  // Products store a bag_quantity_id that points at the UOM master; resolve it
  // so the displayed unit always comes from the selected product.
  const uomNamesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const uom of uoms) map.set(String(uom.id), uom.name);
    return map;
  }, [uoms]);

  const unitFor = (product: Product) => {
    const id = product.bag_quantity_id;
    return id == null ? '' : uomNamesById.get(String(id)) ?? '';
  };

  return (
    <WorkflowShell refreshing={refreshing} onRefresh={onRefresh}>
      <ScreenTitle>Create a Stock Batch</ScreenTitle>
      <BatchStepper active={2} />
      <View className="mt-7">
        <SectionHeading>Select Quantity</SectionHeading>
      </View>

      {items.map((item) => {
        const uom = unitFor(item.product);
        const total = item.quantity * item.packageQuantity;
        return (
          <View key={item.product.id} className="mt-4 overflow-hidden rounded-2xl border border-[#0ba178] bg-canvas">
            <View className="flex-row items-center justify-between bg-[#0ba178] px-4 py-3">
              <View>
                <Text className="text-sm font-lexend-semibold text-white">{item.product.grade || item.product.name}</Text>
                <Text className="text-[10px] font-lexend text-white/80">SKU : {item.product.sku}</Text>
              </View>
              <View className="rounded-full bg-white/20 px-2 py-0.5">
                <Text className="text-[8px] font-lexend-semibold text-white">{item.product.name}</Text>
              </View>
            </View>
            <View className="px-4 py-3">
              <View className="flex-row gap-3">
                <NumberField
                  label="Package Size"
                  value={item.packageQuantity}
                  onChange={(v) => updateItem(item.product.id, { packageQuantity: v })}
                  unit={uom}
                />
              </View>
              <View className="flex-row gap-3">
                <NumberField
                  label="Average Quantity"
                  value={item.avgStandardQuantity}
                  onChange={(v) => updateItem(item.product.id, { avgStandardQuantity: v })}
                  unit={uom}
                />
              </View>
              <View className="mt-4 flex-row gap-3">
                <NumberField
                  label="Number of Packages"
                  value={item.quantity}
                  onChange={(v) => updateItem(item.product.id, { quantity: v })}
                  // unit="Bags"
                  showStepper
                />
                </View>
              <View className="mt-4 flex-row gap-3">
                <View className="flex-1 justify-center rounded-lg bg-[#d9f3e8] px-3 py-2">
                  <Text className="text-[9px] font-lexend-semibold text-[#0b8c6f]">TOTAL MATERIAL QUANTITY</Text>
                  <Text className="mt-1 text-lg font-lexend-bold text-brand">{total} {uom}</Text>
                  <Text className="text-[9px] font-lexend text-muted">{`${item.quantity} bags × ${item.packageQuantity} ${uom} per bag`}</Text>
                </View>
              </View>
              <Text className="mt-3 text-[10px] font-lexend text-muted">
                {item.quantity} QR Labels Will Be Reserved For This Line.
              </Text>
            </View>
          </View>
        );
      })}
      {items.length === 0 ? <Text className="mt-6 text-center text-sm text-muted">No products selected.</Text> : null}

      <StepActions
        onPrevious={() => router.push('/batches/create/select')}
        onNext={() => router.push('/batches/create/details')}
        nextDisabled={items.length === 0}
      />
    </WorkflowShell>
  );
}
