import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { QrCode } from 'lucide-react-native';

import { QrScanner } from '@/components/common/QrScanner';
import { TabSwitcher } from '@/components/common/Primitives';
import { useLoading } from '@/contexts/LoadingContext';
import { useAsyncData } from '@/hooks/useAsyncData';
import { domainApi } from '@/services/domain';
import { WorkflowShell } from './WorkflowShell';
import { RecentScansCard, ShipmentDetailsCard } from './LoadingParts';

export function LoadingScan({ complete = false }: { complete?: boolean }) {
  const { activeSession, refresh: refreshSessions } = useLoading();
  const { data, isLoading, isRefreshing, reload, refresh } = useAsyncData(
    () => (activeSession ? domainApi.session(activeSession.id) : Promise.resolve(null)),
    [activeSession?.id],
  );
  const [busy, setBusy] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (scanFeedback?.type !== 'error') return;
    const timeout = setTimeout(() => setScanFeedback(null), 1000);
    return () => clearTimeout(timeout);
  }, [scanFeedback]);

  const refreshAll = useCallback(async () => {
    await Promise.allSettled([refresh(), refreshSessions()]);
  }, [refresh, refreshSessions]);

  const session = data?.session ?? activeSession;
  const events = data?.events ?? [];
  const qrValues = (session?.qr_values ?? []).filter(Boolean);
  const scanned = session?.scanned ?? 0;
  const total = session?.total ?? 0;
  const expectedQrCount = qrValues.length || total;
  const allQrCodesScanned = expectedQrCount > 0 && scanned >= expectedQrCount;
  const scanningStopped = complete || allQrCodesScanned;
  const percent = total ? Math.round((scanned / total) * 100) : 0;

  const handleScan = async (qrValue: string) => {
    if (!activeSession || busy || scanningStopped) return;
    setScanFeedback(null);
    setBusy(true);
    try {
      const result = await domainApi.scan(activeSession.id, qrValue);
      if (result.result === 'OK') {
        setScanFeedback({
          type: 'success',
          message: `Scanned successfully. ${result.scanned}/${result.total} units loaded.`,
        });
      } else if (result.result === 'DUPLICATE') {
        setScanFeedback({ type: 'error', message: 'Duplicate QR code. This code was already scanned.' });
      } else {
        setScanFeedback({ type: 'error', message: result.error ?? `Scan rejected: ${result.result}` });
      }
      await Promise.allSettled([reload(), refreshSessions()]);
    } catch (cause) {
      setScanFeedback({
        type: 'error',
        message: cause instanceof Error ? cause.message : 'Unable to scan QR.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (!activeSession) {
    return (
      <WorkflowShell refreshing={isRefreshing} onRefresh={refreshAll}>
        <TabSwitcher active="scan" onScan={() => {}} onRecall={() => router.push('/loading/recall')} />
        <Text className="mt-8 text-center text-sm text-muted">No active loading session. Start one from the Loading tab.</Text>
      </WorkflowShell>
    );
  }

  return (
    <WorkflowShell refreshing={isRefreshing} onRefresh={refreshAll}>
      <TabSwitcher active="scan" onScan={() => {}} onRecall={() => router.push('/loading/recall')} />
      <Text className="mt-6 text-base font-lexend-semibold text-ink">
        Scanning Order : #{session?.order_number ?? ''}
      </Text>

      <View className="mt-4 rounded-2xl border border-[#e6e9f2] bg-[#f7f8fd] p-4">
        <View className="flex-row items-start justify-between">
          <View>
            <Text className="text-[10px] font-lexend-semibold text-muted">SCANNED UNITS</Text>
            <Text className="mt-1 text-xl font-lexend-bold text-ink">{`${scanned} / ${total}`}</Text>
          </View>
          <Text className="text-lg font-lexend-bold text-brand">{percent}%</Text>
        </View>
        <View className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#dfe3ee]">
          <View className="h-full rounded-full bg-[#0ba178]" style={{ width: `${percent}%` }} />
        </View>
        <View className="mt-2 flex-row justify-between">
          <Text className="text-[10px] font-lexend text-muted">{total - scanned} units remaining</Text>
          <Text className="text-[10px] font-lexend text-muted">Live</Text>
        </View>
      </View>

      {scanningStopped ? null : (
        <QrScanner
          onScan={handleScan}
          label="Enter QR value to scan"
          feedback={scanFeedback}
          disabled={busy}
        />
      )}
      {allQrCodesScanned ? (
        <View className="mt-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
          <Text className="text-sm font-lexend-semibold text-green-700">
            All {expectedQrCount} QR codes have been scanned. Camera scanning stopped.
          </Text>
        </View>
      ) : null}
      {isLoading ? <ActivityIndicator className="mt-4" color="#0b218c" /> : null}

      <Pressable
        onPress={scanningStopped ? () => router.push('/loading/seal') : () => router.push('/loading/complete')}
        className={`mt-5 h-12 items-center justify-center rounded-xl ${scanningStopped ? 'bg-[#0ba178]' : 'bg-[#d33b4a]'}`}>
        <Text className="text-base font-lexend-semibold text-white">
          {scanningStopped ? 'Seal & Finalize' : 'Stop Scanning'}
        </Text>
      </Pressable>

      {scanningStopped ? null : (
        <View className="mt-4 min-h-36 rounded-2xl border border-[#e6e9f2] bg-canvas p-4">
          <View className="flex-row items-center gap-2">
            <QrCode size={16} color="#6d5ae0" />
            <Text className="text-sm font-lexend-semibold text-ink">QR Codes To Scan</Text>
          </View>
          {qrValues.map((qrValue, index) => (
            <Text key={`${qrValue}-${index}`} selectable className="mt-2 text-xs font-lexend text-muted">
              {qrValue}
            </Text>
          ))}
          {qrValues.length === 0 ? (
            <Text className="mt-2 text-xs font-lexend text-muted">No QR codes are assigned to this order.</Text>
          ) : null}
        </View>
      )}

      <ShipmentDetailsCard session={session} />
      <RecentScansCard events={events} />
    </WorkflowShell>
  );
}
