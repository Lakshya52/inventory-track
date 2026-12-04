import { useState } from 'react';
import { View, Text, TextInput, ActivityIndicator } from 'react-native';
import { Search } from 'lucide-react-native';

import { ScreenSubtitle, ScreenTitle } from '@/components/common/Primitives';
import { useAsyncData } from '@/hooks/useAsyncData';
import { domainApi } from '@/services/domain';
import { WorkflowShell } from './WorkflowShell';

export type QcStatus = 'NOT_MARKED' | 'PASS' | 'PRINTED' | 'FAILED';

const CONFIG: Record<QcStatus, { status: string; banner: string; bg: string; mood: 'neutral' | 'happy' | 'sad' }> = {
  NOT_MARKED: {
    status: 'QC has not been marked yet. QR label printing is available in the web app after QC.',
    banner: 'QC Not Marked',
    bg: 'bg-[#e5c36a]',
    mood: 'neutral',
  },
  PASS: {
    status: 'QC passed. QR label printing is available in the web app.',
    banner: 'QC Passed',
    bg: 'bg-[#8ed8bd]',
    mood: 'happy',
  },
  PRINTED: {
    status: 'QC passed. All QR codes in this batch have been printed.',
    banner: 'QC Passed',
    bg: 'bg-[#8ed8bd]',
    mood: 'happy',
  },
  FAILED: {
    status: 'QC failed. QR label printing is unavailable until QC is passed.',
    banner: 'QC Failed',
    bg: 'bg-[#f3a6a6]',
    mood: 'sad',
  },
};

function FaceIcon({ mood }: { mood: 'neutral' | 'happy' | 'sad' }) {
  const color = mood === 'sad' ? '#b4232f' : mood === 'happy' ? '#0b6e56' : '#8a6a16';
  const mouthStyle =
    mood === 'happy'
      ? { borderBottomWidth: 2, borderBottomColor: color, borderRadius: 12 }
      : mood === 'sad'
        ? { borderTopWidth: 2, borderTopColor: color, borderRadius: 12 }
        : { borderBottomWidth: 2, borderBottomColor: color };
  return (
    <View className="h-16 w-16 items-center justify-center rounded-full border-2" style={{ borderColor: color }}>
      <View className="flex-row gap-3">
        <View className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
        <View className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
      </View>
      <View className="mt-1 h-3 w-6" style={mouthStyle} />
    </View>
  );
}

export function BatchQrDetails({ jobId, status = 'PASS' }: { jobId: string; status?: QcStatus }) {
  const { data, isLoading, isRefreshing, error, reload, refresh } = useAsyncData(() => domainApi.qrJobGroup(jobId), [jobId]);
  const [query, setQuery] = useState('');

  const liveBatchStatus = String(data?.job.batch_status ?? '').toUpperCase();
  const currentStatus: QcStatus = !data
    ? status
    : liveBatchStatus === 'QC_FAILED' || liveBatchStatus === 'REJECTED'
      ? 'FAILED'
      : liveBatchStatus === 'PENDING_QC'
        ? 'NOT_MARKED'
        : data.labels.length > 0 && data.labels.every((label) => Number(label.print_count ?? 0) > 0)
          ? 'PRINTED'
          : 'PASS';
  const config = CONFIG[currentStatus];
  const labels = (data?.labels ?? []).filter((label) => {
    if (!query.trim()) return true;
    return String(label.qr_value ?? '').toLowerCase().includes(query.toLowerCase());
  });

  /*
   * Mobile QR printing is intentionally disabled. Keep the existing handlers
   * commented out so QR printing remains available only through the web app.
   *
   * const [busy, setBusy] = useState(false);
   * const canPrint = currentStatus === 'PASS' && data !== null;
   * const printAll = async () => {
    const groupJobIds = data?.job_ids?.length ? data.job_ids : [jobId];
    const labelsByJob = new Map<string, { printed: number }>();
    for (const label of data?.labels ?? []) {
      if (label.print_job_id === null || label.print_job_id === undefined) continue;
      const id = String(label.print_job_id);
      const counts = labelsByJob.get(id) ?? { printed: 0 };
      if (Number(label.print_count ?? 0) > 0) counts.printed += 1;
      labelsByJob.set(id, counts);
    }
    const jobIdsToPrint = data?.labels.length
      ? [...labelsByJob].filter(([, counts]) => counts.printed === 0).map(([id]) => id)
      : groupJobIds.map(String);
    if (jobIdsToPrint.length === 0) {
      Alert.alert('No unprinted labels', 'There are no complete, unprinted QR jobs remaining in this batch.');
      return;
    }
    setBusy(true);
    const attemptedJobIds: string[] = [];
    try {
      let selectedCount = 0;
      for (const id of jobIdsToPrint) {
        attemptedJobIds.push(id);
        const result = await domainApi.printQrJob(id);
        selectedCount += Number(result.selected_count ?? 0);
      }
      await domainApi.printResult(jobIdsToPrint, 'PRINTED');
      Alert.alert('Print job sent', `${selectedCount} label(s) sent to the print queue.`);
      await reload();
    } catch (cause) {
      let message = cause instanceof Error ? cause.message : 'Unable to print labels.';
      if (attemptedJobIds.length > 0) {
        try {
          await domainApi.printResult(attemptedJobIds, 'FAILED');
        } catch (statusCause) {
          message += ` Print status could not be updated: ${statusCause instanceof Error ? statusCause.message : 'unknown error'}.`;
        }
      }
      Alert.alert('Print failed', message);
    } finally {
      setBusy(false);
    }
  };

   * const reprint = async (labelId: string | number) => {
    try {
      const labelJobId = data?.labels.find((label) => String(label.id) === String(labelId))?.print_job_id ?? jobId;
      await domainApi.reprintLabels(labelJobId, [labelId]);
      Alert.alert('Reprint requested', 'The label was sent to the print queue.');
      await reload();
    } catch (cause) {
      Alert.alert('Reprint failed', cause instanceof Error ? cause.message : 'Unable to reprint label.');
    }
   * };
   */

  return (
    <WorkflowShell refreshing={isRefreshing} onRefresh={refresh}>
      <ScreenTitle>Batch QR Details</ScreenTitle>
      <ScreenSubtitle>Review generated QR labels. Print or reprint them from the web app.</ScreenSubtitle>

      <Text className="mt-6 text-sm font-lexend-semibold leading-5 text-brand">{config.status}</Text>

      <View className={`mt-5 items-center rounded-2xl px-4 py-7 ${config.bg}`}>
        <FaceIcon mood={config.mood} />
        <Text className="mt-2 text-base font-lexend-semibold text-brand">{config.banner}</Text>
        <Text className="mt-4 text-[10px] font-lexend-semibold uppercase text-brand/80">Selected Batch</Text>
        <Text
          selectable
          className="mt-1 text-center text-2xl font-lexend-bold leading-8 text-brand">
          {String(data?.job?.batch_number ?? '-')}
        </Text>
      </View>

      {/* Mobile printing is disabled; use the web app to print these labels.
      {canPrint ? (
        <Pressable
          onPress={printAll}
          disabled={busy}
          className="mt-5 h-12 flex-row items-center justify-center gap-2 rounded-xl bg-[#0ba178]">
          {busy ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <>
              <Printer size={18} color="#ffffff" />
              <Text className="text-base font-lexend-semibold text-white">Send To Print</Text>
            </>
          )}
        </Pressable>
      ) : null}
      */}

      <View className="mt-6">
        {currentStatus !== 'NOT_MARKED' ? (
          <Text className="mb-3 text-sm font-lexend-semibold text-brand">Search QR Codes</Text>
        ) : null}
        <View className="flex-row items-center gap-2">
          <View className="flex-1">
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search Serial Number"
              className="h-12 rounded-xl bg-[#eef1f7] px-4 font-lexend text-ink"
            />
          </View>
          <View className="h-12 w-12 items-center justify-center rounded-xl bg-[#7b86c4]">
            <Search size={18} color="#ffffff" />
          </View>
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator className="mt-6" color="#0b218c" />
      ) : error ? (
        <Text className="mt-6 text-center text-sm text-red-600" onPress={reload}>
          {error}
        </Text>
      ) : (
        <View className="mt-4 rounded-2xl border border-[#e6e9f2] bg-canvas px-4">
          {labels.map((label) => (
            <View key={label.id} className="flex-row items-center border-b border-[#e6e9f2] py-3 last:border-b-0">
              <View className="flex-1">
                <Text className="text-[10px] font-lexend text-muted">
                  {String(label.last_printed_at ?? '').slice(0, 16).replace('T', ' - ')}
                </Text>
                <Text className="mt-1 text-sm font-lexend-semibold text-ink">{label.qr_value}</Text>
                <Text className="mt-1 text-[11px] font-lexend text-muted">
                  {label.grade_name ? `Grade: ${label.grade_name} · ` : ''}
                  {label.product_sku ?? ''} {label.status ? `· ${label.status}` : ''}
                </Text>
              </View>
              {/* Mobile reprinting is disabled; use the web app to reprint.
              {Number(label.print_count ?? 0) > 0 ? (
                <Pressable
                  onPress={() => reprint(label.id)}
                  className="ml-3 h-10 w-10 items-center justify-center rounded-full bg-[#0ba178]">
                  <Printer size={18} color="#ffffff" />
                </Pressable>
              ) : null}
              */}
            </View>
          ))}
          {labels.length === 0 ? <Text className="py-6 text-center text-sm text-muted">No QR codes found.</Text> : null}
        </View>
      )}
    </WorkflowShell>
  );
}
