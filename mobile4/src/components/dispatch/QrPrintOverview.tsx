import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

import { AppHeader } from '@/components/layout/AppHeader';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { ScreenSubtitle, ScreenTitle, SectionHeading } from '@/components/common/Primitives';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { domainApi } from '@/services/domain';
import type { QrJob } from '@/types/domain';
import type { QcStatus } from './BatchQrDetails';

function statusOf(job: {
  batch_status?: string;
  printed_count?: number;
  label_count?: number;
}): QcStatus {
  if (job.batch_status === 'QC_FAILED' || job.batch_status === 'REJECTED') return 'FAILED';
  if (job.batch_status === 'PENDING_QC') return 'NOT_MARKED';
  if ((job.printed_count ?? 0) > 0 && (job.printed_count ?? 0) >= (job.label_count ?? 0)) return 'PRINTED';
  return 'PASS';
}

const STATUS_VIEW: Record<QcStatus, { label: string; bg: string; fg: string }> = {
  NOT_MARKED: { label: 'QC Pending', bg: '#fff3d6', fg: '#946200' },
  PASS: { label: 'QC Passed', bg: '#d9f3e8', fg: '#0b8c6f' },
  PRINTED: { label: 'Printed', bg: '#e7ecfa', fg: '#0b218c' },
  FAILED: { label: 'QC Failed', bg: '#fde7e7', fg: '#b4232f' },
};

const PAGE_SIZE = 10;

export function QrPrintOverview() {
  const { data, isLoading, isRefreshing, error, reload, refresh } = useAsyncData(domainApi.qrJobs);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const debouncedQuery = useDebouncedValue(query, 300);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery]);

  // QC is marked on the whole batch group, so show one card per batch with
  // every product it contains instead of one card per product/job.
  const batches = useMemo(() => {
    const byNumber = new Map<string, QrJob[]>();
    for (const job of data?.items ?? []) {
      const key = String(job.batch_number ?? job.batch_group_id ?? job.id);
      const group = byNumber.get(key) ?? [];
      group.push(job);
      byNumber.set(key, group);
    }

    const statusPriority: QcStatus[] = ['FAILED', 'NOT_MARKED', 'PASS', 'PRINTED'];
    const result = Array.from(byNumber, ([key, jobs]) => {
      const statuses = jobs.map(statusOf);
      return {
        key,
        batchNumber: String(jobs[0]?.batch_number ?? key),
        jobs,
        status: statusPriority.find((status) => statuses.includes(status)) ?? 'PASS',
        labelCount: jobs.reduce((sum, job) => sum + Number(job.label_count ?? 0), 0),
        quantity: jobs.reduce((sum, job) => sum + Number(job.quantity ?? 0), 0),
      };
    });

    if (!debouncedQuery.trim()) return result;
    const q = debouncedQuery.toLowerCase();
    return result.filter(
      (group) =>
        group.batchNumber.toLowerCase().includes(q) ||
        group.jobs.some((job) =>
          [job.job_code, job.product_name, job.product_sku]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q),
        ),
    );
  }, [data, debouncedQuery]);

  const pageCount = Math.max(1, Math.ceil(batches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const visibleBatches = batches.slice(pageStart, pageStart + PAGE_SIZE);

  return (
    <>
      <AppHeader title="QR Labels" />
      <ScreenContainer edges={[]} scroll refreshing={isRefreshing} onRefresh={refresh}>
        <View className="px-5 pt-6">
          <ScreenTitle>QR Labels</ScreenTitle>
          <ScreenSubtitle>Review batch QR labels and their status. Printing is available in the web app.</ScreenSubtitle>

          <View className="mt-8">
            <SectionHeading>Select a Batch</SectionHeading>
          </View>
          <TextInput
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setPage(1);
            }}
            placeholder="Search Created Batches"
            className="mt-3 h-12 rounded-xl bg-[#eef1f7] px-4 font-lexend text-ink"
          />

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
              {visibleBatches.map((group) => {
                const statusView = STATUS_VIEW[group.status];
                return (
                  <Pressable
                    key={group.key}
                    onPress={() => {
                      const job = group.jobs.find((candidate) => candidate.id != null);
                      if (job) router.push(`/qr-print/${job.id}?status=${group.status}`);
                    }}
                    className="flex-row items-center gap-3 rounded-2xl border border-[#e6e9f2] bg-canvas px-4 py-4">
                    <View className="flex-1">
                      <View style={{ backgroundColor: statusView.bg }} className="rounded-full w-[100px] px-2.5 py-1 mb-2 -ml-0.5">
                        <Text style={{ color: statusView.fg, backgroundColor: statusView.bg, width: 'fit-content' }} className="text-[10px] w-fit font-lexend-semibold px-2.5 py-1 rounded-full">
                          {statusView.label}
                        </Text>
                      </View>
                      <Text className="text-[15px] font-lexend-bold text-brand">{group.batchNumber}</Text>
                      <Text className="mt-1 text-xs font-lexend text-muted">
                        {`${group.jobs.length} product${group.jobs.length === 1 ? '' : 's'} · ${group.quantity} units · ${group.labelCount} labels`}
                      </Text>
                    </View>
                    <ChevronRight size={16} color="#0b8c6f" />
                  </Pressable>
                );
              })}
              {batches.length === 0 ? <Text className="text-center text-sm text-muted">No batches found.</Text> : null}
              {pageCount > 1 ? (
                <View className="mt-2 flex-row items-center justify-between">
                  <Pressable
                    onPress={() => setPage((value) => Math.max(1, value - 1))}
                    disabled={currentPage === 1}
                    accessibilityLabel="Previous page"
                    className={`h-9 w-9 items-center justify-center rounded-lg border border-[#dfe3ee] ${
                      currentPage === 1 ? 'opacity-40' : ''
                    }`}>
                    <ChevronLeft size={17} color="#0b218c" />
                  </Pressable>
                  <Text className="flex-1 text-center text-[11px] font-lexend text-muted">
                    {`Page ${currentPage} of ${pageCount} · ${batches.length} batches`}
                  </Text>
                  <Pressable
                    onPress={() => setPage((value) => Math.min(pageCount, value + 1))}
                    disabled={currentPage === pageCount}
                    accessibilityLabel="Next page"
                    className={`h-9 w-9 items-center justify-center rounded-lg border border-[#dfe3ee] ${
                      currentPage === pageCount ? 'opacity-40' : ''
                    }`}>
                    <ChevronRight size={17} color="#0b218c" />
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}

          <View className="h-28" />
        </View>
      </ScreenContainer>
    </>
  );
}
