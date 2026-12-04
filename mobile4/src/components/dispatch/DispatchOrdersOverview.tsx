import { useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ArrowRight, Plus } from 'lucide-react-native';
import { useCallback } from 'react';

import { AppHeader } from '@/components/layout/AppHeader';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { KpiCard } from '@/components/common/KpiCard';
import { ScreenTitle, SectionHeading, StatusPill } from '@/components/common/Primitives';
import { useAsyncData } from '@/hooks/useAsyncData';
import { domainApi } from '@/services/domain';
import type { DispatchOrder } from '@/types/domain';

function label(status: string) {
  if (status === 'APPROVED') return 'Ready to load';
  if (status === 'CLOSED_DISPATCHED') return 'Dispatched';
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'PENDING') return 'Pending';
  return status;
}

export function DispatchOrdersOverview() {
  const { data, isLoading, isRefreshing, error, reload, refresh } = useAsyncData(domainApi.dispatchOrders);
  const [query, setQuery] = useState('');
  const [eligibleCount, setEligibleCount] = useState<number | null>(null);
  const [eligibilityError, setEligibilityError] = useState<string | null>(null);
  const [isCheckingEligibility, setIsCheckingEligibility] = useState(true);
  const [isRefreshingScreen, setIsRefreshingScreen] = useState(false);

  const refreshEligibility = useCallback(async () => {
    setIsCheckingEligibility(true);
    setEligibilityError(null);
    try {
      const result = await domainApi.eligibleBatches();
      const eligible = (result.children ?? []).filter((row) => {
        const remaining = Number(row.available_quantity ?? row.quantity ?? 0);
        return remaining > 0 && row.qr_printed === true;
      });
      setEligibleCount(eligible.length);
    } catch (cause: unknown) {
      setEligibleCount(null);
      setEligibilityError(cause instanceof Error ? cause.message : 'Unable to check available batches.');
    } finally {
      setIsCheckingEligibility(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setIsRefreshingScreen(true);
    try {
      await Promise.all([refresh(), refreshEligibility()]);
    } finally {
      setIsRefreshingScreen(false);
    }
  }, [refresh, refreshEligibility]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      setEligibleCount(null);
      setEligibilityError(null);
      void refreshEligibility();
      const interval = setInterval(() => {
        void refreshEligibility();
      }, 30_000);
      return () => clearInterval(interval);
    }, [reload, refreshEligibility]),
  );

  const orders = useMemo(() => {
    const all = data ?? [];
    if (!query.trim()) return all;
    const q = query.toLowerCase();
    return all.filter((order) =>
      [order.order_number, order.batch_number, order.client_name, order.product_name]
        .some((value) => String(value ?? '').toLowerCase().includes(q)),
    );
  }, [data, query]);

  const approved = (data ?? []).filter((o) => o.status === 'APPROVED').length;
  const dispatched = (data ?? []).filter((o) => o.status === 'CLOSED_DISPATCHED').length;

  return (
    <>
      <AppHeader title="Dispatch orders" />
      <ScreenContainer
        edges={[]}
        scroll
        refreshing={isRefreshing || isRefreshingScreen}
        onRefresh={refreshAll}>
        <View className="px-5 pt-6">
          <ScreenTitle>{'All Dispatch\nOrders'}</ScreenTitle>

          <View className="mt-6 flex-row gap-3">
            <KpiCard value={String(data?.length ?? 0)} label="Total orders" />
            <KpiCard value={String(approved)} label="Ready to load" />
            <KpiCard value={String(dispatched)} label="Dispatched" highlight />
          </View>

          <Pressable
            onPress={() => {
              if (isCheckingEligibility || eligibleCount === null || eligibleCount === 0) return;
              router.push('/dispatch/create');
            }}
            disabled={isCheckingEligibility || eligibleCount === null || eligibleCount === 0}
            className={`mt-6 h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-[#0ba178] ${
              isCheckingEligibility || eligibleCount === null || eligibleCount === 0 ? 'opacity-50' : ''
            }`}>
            <Plus size={20} color="#ffffff" />
            <Text className="text-base font-lexend-semibold text-white">Create new Dispatch</Text>
          </Pressable>
          {!isCheckingEligibility && eligibleCount === 0 ? (
            <>
              <Text className="mt-2 text-center text-xs font-lexend-semibold text-red-600">
                No batches available to create dispatch orders.
              </Text>
              <Text className="mt-2 text-center text-xs font-lexend-semibold text-red-600">
                Please wait for QC approval and QR printing in the web app.
              </Text>
            </>
          ) : eligibilityError ? (
            <Text className="mt-2 text-center text-xs font-lexend-semibold text-red-600">
              Unable to check available batches: {eligibilityError}
            </Text>
          ) : null}

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search Dispatch Orders"
            className="mt-5 h-12 rounded-xl bg-[#eef1f7] px-4 font-lexend text-ink"
          />

          {(data?.length ?? 0) > 0 || isLoading || error ? (
            <View className="mt-7">
              <SectionHeading>Recent Orders</SectionHeading>
            </View>
          ) : null}

          {isLoading ? (
            <ActivityIndicator className="mt-6" color="#0b218c" />
          ) : error ? (
            <Text className="mt-6 text-center text-sm text-red-600" onPress={reload}>{error}</Text>
          ) : (data?.length ?? 0) > 0 ? (
            <View className="mt-3 overflow-hidden rounded-2xl border border-[#e6e9f2] bg-canvas">
              {orders.length === 0 ? (
                <Text className="p-6 text-center text-sm text-muted">No orders found.</Text>
              ) : (
                orders.map((order, index) => (
                  <Pressable
                    key={order.id}
                    onPress={() => router.push(`/dispatch/${order.id}`)}
                    className={`flex-row items-center gap-3 px-4 py-3 ${
                      index !== orders.length - 1 ? 'border-b border-[#e6e9f2]' : ''
                    }`}>
                    <View className="flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text className="text-xs font-lexend-semibold text-ink">Order #{order.order_number}</Text>
                        <StatusPill>{label(order.status)}</StatusPill>
                      </View>
                      <Text className="mt-1 text-[11px] font-lexend text-muted">
                        {order.client_name ?? 'Client'} · {order.quantity ?? 0} units
                      </Text>
                    </View>
                    <View className="h-8 w-8 items-center justify-center rounded-full bg-[#0ba178]">
                      <ArrowRight size={16} color="#ffffff" />
                    </View>
                  </Pressable>
                ))
              )}
            </View>
          ) : null}

          <View className="h-28" />
        </View>
      </ScreenContainer>
    </>
  );
}
