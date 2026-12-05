import { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Plus, X } from 'lucide-react-native';

import { AppHeader } from '@/components/layout/AppHeader';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { KpiCard } from '@/components/common/KpiCard';
import { ScreenSubtitle, ScreenTitle, SectionHeading } from '@/components/common/Primitives';
import { useAsyncData } from '@/hooks/useAsyncData';
import { domainApi } from '@/services/domain';
import { BatchCard } from './BatchCard';

interface BatchChild extends Record<string, unknown> {
  product_id?: string | number;
  product_sku?: string;
  product_grade?: string;
  grade_name?: string;
  package_quantity?: string | number;
  quantity?: string | number;
  uom?: string;
  batch_number?: string;
  status?: string;
  manufacturing_date?: string;
  expiry_date?: string;
  warehouse_name?: string;
  location_code?: string;
  qr_count?: string | number;
  printed_label_count?: string | number;
  available_quantity?: string | number;
  reserved_quantity?: string | number;
  recalled_quantity?: string | number;
  barcode_value?: string;
}

interface BatchGroup extends Record<string, unknown> {
  group_key?: string;
  batch_number?: string;
  product_count?: string | number;
  total_quantity?: string | number;
  status?: string;
  created_at?: string;
  batches?: BatchChild[];
}

interface ProductSummary {
  grade: string;
  quantity: number;
}

interface GradeLotSummary {
  grade: string;
  quantity: number;
  manufacturingDate: string;
  expiryDate: string;
}

function summarizeProducts(children: BatchChild[]): ProductSummary[] {
  const products = new Map<string, ProductSummary>();

  for (const child of children) {
    const grade = child.product_grade || child.grade_name || 'Grade not set';
    const key = JSON.stringify([
      child.product_id ?? child.product_sku ?? grade,
      grade,
      child.package_quantity ?? null,
      child.uom ?? null,
    ]);
    const quantity = Number(child.quantity ?? 0);
    const existing = products.get(key);

    if (existing) {
      existing.quantity += Number.isFinite(quantity) ? quantity : 0;
    } else {
      products.set(key, { grade, quantity: Number.isFinite(quantity) ? quantity : 0 });
    }
  }

  return [...products.values()];
}

function summarizeGradeLots(children: BatchChild[]): GradeLotSummary[] {
  const grades = new Map<string, GradeLotSummary>();

  for (const child of children) {
    const grade = child.product_grade || child.grade_name || 'Grade not set';
    const manufacturingDate = displayValue(child.manufacturing_date).slice(0, 10);
    const expiryDate = displayValue(child.expiry_date).slice(0, 10);
    const key = JSON.stringify([grade, manufacturingDate, expiryDate]);
    const quantity = Number(child.quantity ?? 0);
    const existing = grades.get(key);

    if (existing) {
      existing.quantity += Number.isFinite(quantity) ? quantity : 0;
    } else {
      grades.set(key, {
        grade,
        quantity: Number.isFinite(quantity) ? quantity : 0,
        manufacturingDate,
        expiryDate,
      });
    }
  }

  return [...grades.values()];
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—';
  return String(value);
}

export function BatchesOverview() {
  const { data, isLoading, isRefreshing, error, reload, refresh } = useAsyncData(domainApi.batchGroups);
  const [query, setQuery] = useState('');
  const [selectedBatch, setSelectedBatch] = useState<BatchGroup | null>(null);

  const groups = useMemo(() => {
    const all = (data?.items as BatchGroup[]) ?? [];
    if (!query.trim()) return all;
    const q = query.toLowerCase();
    return all.filter((group) => {
      const children = group.batches ?? [];
      return (
        String(group.batch_number ?? '').toLowerCase().includes(q) ||
        children.some((child) =>
          [child.product_grade, child.grade_name, child.product_sku]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q),
        )
      );
    });
  }, [data, query]);

  const totalBatches = data?.total ?? 0;
  const batchGroups = (data?.items as BatchGroup[]) ?? [];
  const totalUnits = batchGroups.reduce((sum, group) => sum + Number(group.total_quantity ?? 0), 0);
  const totalGrades = new Set(
    batchGroups.flatMap((group) =>
      (group.batches ?? []).map((child) => String(child.product_id ?? '')),
    ),
  ).size;
  const selectedChildren = selectedBatch?.batches ?? [];
  const selectedGradeCount = new Set(
    selectedChildren.map((child) => child.product_grade || child.grade_name || 'Grade not set'),
  ).size;

  return (
    <>
      <AppHeader title="Batches" />
      <ScreenContainer edges={[]} scroll refreshing={isRefreshing} onRefresh={refresh}>
        <View className="px-5 pt-6">
          <ScreenTitle>{'Manage Product\nBatches'}</ScreenTitle>
          <ScreenSubtitle>Group multiple products in a single batch.</ScreenSubtitle>

          <View className="mt-8">
            <SectionHeading>Quick KPIs / Overview</SectionHeading>
          </View>
          <View className="mt-3 flex-row gap-3">
            <KpiCard value={String(totalBatches)} label="Total batches" />
            <KpiCard value={String(totalGrades)} label="Total grades" />
            <KpiCard value={String(totalUnits)} label="Total units" highlight />
          </View>

          <Pressable
            onPress={() => router.push('/batches/create/select')}
            className="mt-6 h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-[#0ba178]">
            <Plus size={20} color="#ffffff" />
            <Text className="text-base font-lexend-semibold text-white">Create New Batch</Text>
          </Pressable>

          <View className="mt-8">
            <SectionHeading>Recent batches</SectionHeading>
          </View>
          <View className="mt-3">
            <TextInputSearch value={query} onChange={setQuery} />
          </View>

          {isLoading ? (
            <View className="mt-6 items-center">
              <ActivityIndicator color="#0b218c" />
            </View>
          ) : error ? (
            <Text className="mt-6 text-center text-sm text-red-600" onPress={reload}>
              {error}
            </Text>
          ) : (
            <View className="mt-4 gap-3">
              {groups.map((group) => {
                const summaries = summarizeProducts(group.batches ?? []);
                return (
                  <BatchCard
                    key={String(group.group_key)}
                    id={String(group.batch_number ?? '')}
                    summary={summaries.length
                      ? summaries.map(({ grade, quantity }) => `Grade: ${grade} · ${quantity} units`).join('\n')
                      : 'No product details'}
                    meta={`${group.total_quantity ?? 0} units · ${String(group.created_at ?? '').slice(0, 10)}`}
                    count={`${group.product_count ?? 0} products`}
                    onPress={() => setSelectedBatch(group)}
                  />
                );
              })}
              {groups.length === 0 ? <Text className="text-center text-sm text-muted">No batches found.</Text> : null}
            </View>
          )}

          <View className="h-28" />
        </View>
      </ScreenContainer>
      <Modal
        visible={selectedBatch !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBatch(null)}>
        <View className="flex-1 items-center justify-center bg-black/40 px-5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close batch details"
            className="absolute inset-0"
            onPress={() => setSelectedBatch(null)}
          />
          {selectedBatch ? (
            <View className="w-full overflow-hidden rounded-3xl bg-canvas" style={{ maxHeight: '85%' }}>
              <View className="flex-row items-start justify-between border-b border-[#e6e9f2] px-5 py-4">
                <View className="flex-1 pr-4">
                  <Text className="text-xs font-lexend text-muted">BATCH DETAILS</Text>
                  <Text className="mt-1 text-xl font-lexend-bold text-brand">
                    {displayValue(selectedBatch.batch_number)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close batch details"
                  hitSlop={10}
                  onPress={() => setSelectedBatch(null)}
                  className="h-9 w-9 items-center justify-center rounded-full bg-[#eef1f7]">
                  <X size={20} color="#14204b" />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20 }}>
                <View className="flex-row rounded-xl bg-[#f7f8fd] px-2 py-3">
                  <CompactMetric label="Products" value={displayValue(selectedBatch.product_count)} />
                  <CompactMetric label="Grades" value={String(selectedGradeCount)} />
                  <CompactMetric label="Quantity" value={displayValue(selectedBatch.total_quantity)} />
                </View>

                <Text className="mb-2 mt-4 text-sm font-lexend-semibold text-ink">
                  Grade dates
                </Text>
                {summarizeGradeLots(selectedChildren).map((summary, index) => (
                  <View
                    key={`${summary.grade}-${summary.manufacturingDate}-${summary.expiryDate}-${index}`}
                    className="mb-2 rounded-xl border border-[#e6e9f2] bg-white px-3 py-2">
                    <View className="flex-row items-center justify-between">
                      <Text className="flex-1 pr-3 text-sm font-lexend-semibold text-brand">
                        {summary.grade}
                      </Text>
                      <Text className="text-xs font-lexend-semibold text-ink">
                        {summary.quantity} units
                      </Text>
                    </View>
                    <View className="mt-1 flex-row">
                      <Text className="flex-1 text-[10px] font-lexend text-muted">
                        MFD {summary.manufacturingDate}
                      </Text>
                      <Text className="flex-1 text-[10px] font-lexend text-muted">
                        EXP {summary.expiryDate}
                      </Text>
                    </View>
                  </View>
                ))}
                {selectedChildren.length === 0 ? (
                  <Text className="text-sm font-lexend text-muted">No grade details available.</Text>
                ) : null}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

function CompactMetric({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 items-center px-1">
      <Text className="text-[10px] font-lexend text-muted">{label}</Text>
      <Text className="mt-0.5 text-sm font-lexend-semibold text-ink" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function TextInputSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="Search batch ID or product"
      className="h-10 rounded-xl border border-[#dfe3ee] px-4 font-lexend text-sm text-ink"
    />
  );
}
