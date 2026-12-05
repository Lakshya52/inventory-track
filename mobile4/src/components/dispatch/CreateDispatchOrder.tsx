import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
	View,
	Text,
	TextInput,
	Pressable,
	Modal,
	FlatList,
	ScrollView,
	ActivityIndicator,
	Alert,
} from "react-native";
import { router } from "expo-router";
import {
	ArrowLeft,
	CalendarDays,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Clock,
	Minus,
	Phone,
	Plus,
	Search,
	X,
} from "lucide-react-native";

import { ScreenTitle } from "@/components/common/Primitives";
import { useAppData } from "@/contexts/AppDataContext";
import { useAsyncData } from "@/hooks/useAsyncData";
import { domainApi } from "@/services/domain";
import { WorkflowShell } from "./WorkflowShell";

interface AvailableLabel {
	id: number;
	batch_id: number;
	qr_value: string;
	serial_no: number;
}

interface BatchUnit {
	id: string | number;
	batchNumber: string;
	available: number;
	location: string;
}

interface GradeSelection {
	key: string;
	batchNumber: string;
	grade: string;
	products: string[];
	skus: string[];
	available: number;
	locations: string[];
	units: BatchUnit[];
}

interface BatchGroup {
	key: string;
	batchNumber: string;
	available: number;
	grades: GradeSelection[];
}

function groupEligibleBatches(
	rows: Array<Record<string, unknown>>,
): BatchGroup[] {
	const groups = new Map<string, BatchGroup>();
	const gradesByGroup = new Map<string, Map<string, GradeSelection>>();

	for (const row of rows) {
		const id = row.id;
		if (
			(typeof id !== "string" && typeof id !== "number") ||
			row.qr_printed !== true
		)
			continue;

		const available = Number(row.available_quantity ?? row.quantity ?? 0);
		if (!Number.isFinite(available) || available <= 0) continue;

		const batchNumber = String(
			row.parent_batch_number ?? row.batch_number ?? id,
		);
		let group = groups.get(batchNumber);
		if (!group) {
			group = { key: batchNumber, batchNumber, available: 0, grades: [] };
			groups.set(batchNumber, group);
			gradesByGroup.set(batchNumber, new Map());
		}

		const productKey = String(
			row.product_id ??
				`${row.product_name ?? ""}|${row.grade_name ?? row.product_grade ?? ""}`,
		);
		const gradeName = String(
			row.grade_name ?? row.product_grade ?? "",
		).trim();
		const gradeKey = gradeName
			? gradeName.toLowerCase()
			: `ungraded:${productKey}`;
		const gradeMap = gradesByGroup.get(batchNumber)!;
		let grade = gradeMap.get(gradeKey);
		if (!grade) {
			grade = {
				key: `${batchNumber}::${gradeKey}`,
				batchNumber,
				grade: gradeName || "Grade not set",
				products: [],
				skus: [],
				available: 0,
				locations: [],
				units: [],
			};
			gradeMap.set(gradeKey, grade);
			group.grades.push(grade);
		}

		const productName = String(row.product_name ?? "").trim();
		const sku = String(row.product_sku ?? "").trim();
		if (productName && !grade.products.includes(productName))
			grade.products.push(productName);
		if (sku && !grade.skus.includes(sku)) grade.skus.push(sku);
		const location = String(
			row.storage_location ?? row.location_code ?? "",
		);
		if (location && !grade.locations.includes(location))
			grade.locations.push(location);
		grade.available += available;
		grade.units.push({
			id,
			batchNumber: String(row.batch_number ?? ""),
			available,
			location,
		});
		group.available += available;
	}

	for (const group of groups.values()) {
		group.grades.sort((a, b) =>
			a.grade.localeCompare(b.grade, undefined, { numeric: true }),
		);
	}
	return [...groups.values()].sort((a, b) =>
		b.batchNumber.localeCompare(a.batchNumber, undefined, {
			numeric: true,
		}),
	);
}

export function CreateDispatchOrder() {
	const { clients, refresh: refreshAppData } = useAppData();
	const {
		data: groups,
		isLoading,
		isRefreshing,
		error: batchesError,
		refresh,
	} = useAsyncData(domainApi.eligibleBatches);
	const [clientId, setClientId] = useState<string | number | null>(null);
	const [clientOpen, setClientOpen] = useState(false);
	const [batchOpen, setBatchOpen] = useState(false);
	const [qrGradeKey, setQrGradeKey] = useState<string | null>(null);
	const [batchSearch, setBatchSearch] = useState("");
	const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
	const [selectedGradeKeys, setSelectedGradeKeys] = useState<string[]>([]);
	const [labelsByGrade, setLabelsByGrade] = useState<
		Record<string, AvailableLabel[]>
	>({});
	const [selectedLabels, setSelectedLabels] = useState<
		Record<string, string[]>
	>({});
	const [loadingGradeKeys, setLoadingGradeKeys] = useState<string[]>([]);
	const [gradeErrors, setGradeErrors] = useState<Record<string, string>>({});
	const [driverName, setDriverName] = useState("");
	const [driverPhone, setDriverPhone] = useState("");
	const [vehicle, setVehicle] = useState("");
	const [container, setContainer] = useState("");
	const [scheduled, setScheduled] = useState<Date | null>(null);
	const [busy, setBusy] = useState(false);

	const refreshAll = useCallback(async () => {
		await Promise.allSettled([refresh(), refreshAppData()]);
	}, [refresh, refreshAppData]);

	const eligible = useMemo(
		() =>
			(groups?.children ?? []).filter((row) => {
				const remaining = Number(
					row.available_quantity ?? row.quantity ?? 0,
				);
				return remaining > 0 && row.qr_printed === true;
			}),
		[groups],
	);
	const batchGroups = useMemo(
		() => groupEligibleBatches(eligible),
		[eligible],
	);
	const gradeByKey = useMemo(
		() =>
			new Map(
				batchGroups.flatMap((group) =>
					group.grades.map((grade) => [grade.key, grade] as const),
				),
			),
		[batchGroups],
	);
	const filteredGroups = useMemo(() => {
		const query = batchSearch.trim().toLowerCase();
		if (!query) return batchGroups;
		return batchGroups
			.map((group) => ({
				...group,
				grades: group.grades.filter((grade) =>
					`${grade.grade} ${grade.products.join(" ")} ${grade.skus.join(" ")} ${group.batchNumber} ${grade.locations.join(" ")}`
						.toLowerCase()
						.includes(query),
				),
			}))
			.filter((group) => group.grades.length > 0);
	}, [batchGroups, batchSearch]);

	const client = clients.find((c) => String(c.id) === String(clientId));
	const activeQrGrade = qrGradeKey
		? (gradeByKey.get(qrGradeKey) ?? null)
		: null;
	const activeQrLabels = activeQrGrade
		? (labelsByGrade[activeQrGrade.key] ?? [])
		: [];
	const activePickedIds = activeQrGrade
		? (selectedLabels[activeQrGrade.key] ?? [])
		: [];
	const activePickedSet = new Set(activePickedIds);
	const closeBatchPicker = () => {
		setBatchOpen(false);
		setQrGradeKey(null);
	};

	const loadGradeLabels = useCallback(async (grade: GradeSelection) => {
		setLoadingGradeKeys((current) => [...current, grade.key]);
		setGradeErrors((current) => {
			const next = { ...current };
			delete next[grade.key];
			return next;
		});
		try {
			const batchIds = grade.units.map((unit) => String(unit.id));
			const labels: AvailableLabel[] = [];
			for (let index = 0; index < batchIds.length; index += 200) {
				labels.push(
					...(await domainApi.availableLabels(
						batchIds.slice(index, index + 200).join(","),
					)),
				);
			}
			const uniqueLabels = [
				...new Map(
					labels.map((label) => [String(label.id), label]),
				).values(),
			].sort((a, b) =>
				a.qr_value.localeCompare(b.qr_value, undefined, {
					numeric: true,
				}),
			);
			setLabelsByGrade((current) => ({
				...current,
				[grade.key]: uniqueLabels,
			}));
			if (uniqueLabels.length === 0) {
				setGradeErrors((current) => ({
					...current,
					[grade.key]:
						"No printed, unassigned QR codes are available for this grade.",
				}));
				return;
			}
			setSelectedGradeKeys((current) =>
				current.includes(grade.key) ? current : [...current, grade.key],
			);
			setSelectedLabels((current) => ({
				...current,
				[grade.key]: uniqueLabels.map((label) => String(label.id)),
			}));
		} catch (cause) {
			setGradeErrors((current) => ({
				...current,
				[grade.key]:
					cause instanceof Error
						? cause.message
						: "Could not load QR codes for this grade.",
			}));
		} finally {
			setLoadingGradeKeys((current) =>
				current.filter((key) => key !== grade.key),
			);
		}
	}, []);

	const toggleGrade = (grade: GradeSelection) => {
		if (loadingGradeKeys.includes(grade.key)) return;
		if (selectedGradeKeys.includes(grade.key)) {
			setSelectedGradeKeys((current) =>
				current.filter((key) => key !== grade.key),
			);
			setSelectedLabels((current) => {
				const next = { ...current };
				delete next[grade.key];
				return next;
			});
			return;
		}

		const cachedLabels = labelsByGrade[grade.key];
		if (cachedLabels) {
			if (cachedLabels.length === 0) return;
			setSelectedGradeKeys((current) => [...current, grade.key]);
			setSelectedLabels((current) => ({
				...current,
				[grade.key]: cachedLabels.map((label) => String(label.id)),
			}));
			return;
		}
		void loadGradeLabels(grade);
	};

	const toggleLabel = (gradeKey: string, labelId: string) => {
		setSelectedLabels((current) => {
			const picked = new Set(current[gradeKey] ?? []);
			if (picked.has(labelId)) picked.delete(labelId);
			else picked.add(labelId);
			return { ...current, [gradeKey]: [...picked] };
		});
	};

	const adjustQuantity = (grade: GradeSelection, delta: number) => {
		const labels = labelsByGrade[grade.key] ?? [];
		setSelectedLabels((current) => {
			const picked = current[grade.key] ?? [];
			if (delta > 0) {
				const pickedSet = new Set(picked);
				const nextLabel = labels.find(
					(label) => !pickedSet.has(String(label.id)),
				);
				return nextLabel
					? {
							...current,
							[grade.key]: [...picked, String(nextLabel.id)],
						}
					: current;
			}
			return picked.length > 1
				? { ...current, [grade.key]: picked.slice(0, -1) }
				: current;
		});
	};

	const selectedCount = selectedGradeKeys.reduce(
		(total, key) => total + (selectedLabels[key]?.length ?? 0),
		0,
	);

	const buildOrderItems = () => {
		const byBatch = new Map<
			string,
			{ batch_id: number; label_ids: number[] }
		>();
		for (const gradeKey of selectedGradeKeys) {
			const pickedIds = new Set(selectedLabels[gradeKey] ?? []);
			for (const label of labelsByGrade[gradeKey] ?? []) {
				if (!pickedIds.has(String(label.id))) continue;
				const key = String(label.batch_id);
				const item = byBatch.get(key) ?? {
					batch_id: label.batch_id,
					label_ids: [],
				};
				item.label_ids.push(label.id);
				byBatch.set(key, item);
			}
		}
		return [...byBatch.values()].map((item) => ({
			...item,
			quantity: item.label_ids.length,
		}));
	};

	const submit = async () => {
		if (!clientId) {
			Alert.alert("Missing selection", "Select a client.");
			return;
		}
		const items = buildOrderItems();
		if (items.length === 0) {
			Alert.alert(
				"Missing selection",
				"Select at least one available QR code.",
			);
			return;
		}
		if (
			!driverName.trim() ||
			!driverPhone.trim() ||
			!vehicle.trim() ||
			!container.trim()
		) {
			Alert.alert(
				"Missing transporter details",
				"All transporter fields are required.",
			);
			return;
		}
		if (!scheduled || !Number.isFinite(scheduled.getTime())) {
			Alert.alert(
				"Missing scheduled dispatch",
				"Select a dispatch date and time.",
			);
			return;
		}
		setBusy(true);
		try {
			await domainApi.createDispatchOrder({
				client_id: clientId,
				items,
				driver_name: driverName.trim(),
				driver_phone: driverPhone.trim(),
				vehicle_number: vehicle.trim(),
				container_number: container.trim(),
				scheduled_dispatch_at: scheduled.toISOString(),
			});
			Alert.alert(
				"Order created",
				"The dispatch order is ready to load.",
			);
			router.push("/dispatch");
		} catch (cause) {
			Alert.alert(
				"Order failed",
				cause instanceof Error
					? cause.message
					: "Unable to create order.",
			);
		} finally {
			setBusy(false);
		}
	};

	return (
		<WorkflowShell refreshing={isRefreshing} onRefresh={refreshAll}>
			<ScreenTitle>{"Create Dispatch\nOrder"}</ScreenTitle>

			<View className="mt-7">
				<Text className="text-sm font-lexend-semibold text-ink">
					1. Select Client / Party / Customer
				</Text>
				<Pressable
					onPress={() => setClientOpen(true)}
					className="mt-3 h-12 flex-row items-center justify-between rounded-xl bg-[#eef1f7] px-4"
				>
					<Text className="font-lexend text-ink">
						{client?.name ?? "Search Or Select Party"}
					</Text>
					<ChevronDown size={18} color="#65718c" />
				</Pressable>
			</View>

			<View className="mt-6">
				<Text className="text-sm font-lexend-semibold text-ink">
					2. Select Available Batches
				</Text>
				<Pressable
					onPress={() => setBatchOpen(true)}
					className="mt-3 h-12 flex-row items-center justify-between rounded-xl bg-[#eef1f7] px-4"
				>
					<Text
						className={`flex-1 font-lexend ${selectedCount > 0 ? "text-ink" : "text-muted"}`}
						numberOfLines={1}
					>
						{selectedCount > 0
							? `${selectedCount} bag(s) selected · ${selectedGradeKeys.length} grade(s)`
							: "Search Or Select Available Batches"}
					</Text>
					<ChevronDown size={18} color="#65718c" />
				</Pressable>
				{selectedCount > 0 ? (
					<Text className="mt-2 text-xs font-lexend text-muted">
						Tap to review selected QR codes or add more batches.
					</Text>
				) : null}
				{isLoading ? (
					<ActivityIndicator className="mt-3" color="#0b218c" />
				) : null}
				{batchesError ? (
					<Text className="mt-2 text-xs font-lexend text-red-600">
						{batchesError}
					</Text>
				) : null}
			</View>

			<View className="mt-6 border-t border-line pt-5">
				<Text className="text-base font-lexend-semibold text-ink">
					3. Transporter Details
				</Text>
				<Field
					label="TRANSPORTER NAME *"
					value={driverName}
					onChange={setDriverName}
					// placeholder="e.g. Ramesh Transport Co."
				/>
				<Field
					label="TRANSPORTER MOBILE NUMBER *"
					value={driverPhone}
					onChange={setDriverPhone}
					// placeholder="e.g. 98765 43210"
					icon={<Phone size={18} color="#8e96ac" />}
				/>
				<Field
					label="VEHICLE NUMBER *"
					value={vehicle}
					onChange={setVehicle}
					// placeholder="e.g. MH-12-AB-1234"
				/>
				<Field
					label="CONTAINER NUMBER *"
					value={container}
					onChange={setContainer}
					// placeholder="e.g. CONT-9021"
				/>
				<SchedulePicker value={scheduled} onChange={setScheduled} />
			</View>

			{busy ? (
				<ActivityIndicator className="mt-4" color="#0b218c" />
			) : null}
			<Pressable
				onPress={submit}
				disabled={busy}
				className="mt-6 h-12 items-center justify-center rounded-xl bg-[#0ba178]"
			>
				<Text className="text-base font-lexend-semibold text-white">
					Create Order
				</Text>
			</Pressable>

			<PickerModal
				visible={clientOpen}
				title="Select Client"
				onClose={() => setClientOpen(false)}
				data={clients}
				keyExtractor={(item) => String(item.id)}
				renderLabel={(item) => item.name}
				onSelect={(item) => {
					setClientId(item.id);
					setClientOpen(false);
				}}
			/>
			<Modal
				visible={batchOpen}
				animationType="slide"
				onRequestClose={closeBatchPicker}
			>
				<View className="flex-1 bg-canvas pt-12">
					{activeQrGrade ? (
						<>
							<View className="flex-row items-center gap-3 px-4 pb-4">
								<Pressable
									onPress={() => setQrGradeKey(null)}
									accessibilityLabel="Back to available batches"
									className="h-10 w-10 items-center justify-center rounded-full bg-[#eef1f7]"
								>
									<ArrowLeft size={19} color="#14204b" />
								</Pressable>
								<View className="flex-1">
									<Text className="text-base font-lexend-bold text-brand">
										Choose QR codes
									</Text>
									<Text
										className="mt-1 text-xs font-lexend text-muted"
										numberOfLines={1}
									>
										{activeQrGrade.grade}
									</Text>
								</View>
								<Pressable
									onPress={closeBatchPicker}
									accessibilityLabel="Close batch selection"
								>
									<X size={22} color="#14204b" />
								</Pressable>
							</View>

							<View className="mx-4 mb-3 rounded-xl border border-[#e6e9f2] bg-white p-3">
								<Text className="text-xs font-lexend-semibold text-ink">
									{activeQrGrade.grade}
								</Text>
								<Text className="mt-1 text-[10px] font-lexend text-muted">
									{activeQrGrade.batchNumber} ·{" "}
									{activeQrGrade.products.join(", ")} ·{" "}
									{activeQrGrade.available} available
								</Text>
							</View>

							<View className="mx-4 mb-3 rounded-xl bg-[#eef1f7] p-3">
								<View className="flex-row items-center justify-between">
									<View>
										<Text className="text-[10px] font-lexend-semibold uppercase text-muted">
											Quantity to dispatch
										</Text>
										<Text className="mt-1 text-xs font-lexend text-ink">
											{activePickedIds.length} of{" "}
											{activeQrLabels.length} QR codes
										</Text>
									</View>
									<View className="flex-row items-center gap-2">
										<Pressable
											onPress={() =>
												adjustQuantity(
													activeQrGrade,
													-1,
												)
											}
											disabled={
												activePickedIds.length <= 1
											}
											accessibilityLabel="Decrease quantity"
											className="h-9 w-9 items-center justify-center rounded-lg border border-[#dfe3ee] bg-white disabled:opacity-40"
										>
											<Minus size={15} color="#14204b" />
										</Pressable>
										<Text className="min-w-6 text-center text-sm font-lexend-semibold text-ink">
											{activePickedIds.length}
										</Text>
										<Pressable
											onPress={() =>
												adjustQuantity(activeQrGrade, 1)
											}
											disabled={
												activePickedIds.length >=
												activeQrLabels.length
											}
											accessibilityLabel="Increase quantity"
											className="h-9 w-9 items-center justify-center rounded-lg border border-[#dfe3ee] bg-white disabled:opacity-40"
										>
											<Plus size={15} color="#14204b" />
										</Pressable>
									</View>
								</View>
								<View className="mt-3 flex-row justify-end gap-4">
									<Pressable
										onPress={() =>
											setSelectedLabels((current) => ({
												...current,
												[activeQrGrade.key]:
													activeQrLabels.map(
														(label) =>
															String(label.id),
													),
											}))
										}
									>
										<Text className="text-xs font-lexend-semibold text-brand">
											Select all
										</Text>
									</Pressable>
									<Pressable
										onPress={() =>
											setSelectedLabels((current) => ({
												...current,
												[activeQrGrade.key]: [],
											}))
										}
									>
										<Text className="text-xs font-lexend-semibold text-muted">
											Clear
										</Text>
									</Pressable>
								</View>
							</View>

							<ScrollView
								className="flex-1 px-4"
								keyboardShouldPersistTaps="handled"
							>
								<View className="flex-row flex-wrap gap-2 pb-4">
									{activeQrLabels.map((label) => {
										const picked = activePickedSet.has(
											String(label.id),
										);
										return (
											<Pressable
												key={label.id}
												onPress={() =>
													toggleLabel(
														activeQrGrade.key,
														String(label.id),
													)
												}
												accessibilityRole="button"
												accessibilityState={{
													selected: picked,
												}}
												className={`flex-row items-center gap-2 rounded-full border px-3 py-2.5 ${
													picked
														? "border-[#4f46e5] bg-[#4f46e5]"
														: "border-[#dfe3ee] bg-white"
												}`}
											>
												{picked ? (
													<Check
														size={12}
														color="#ffffff"
													/>
												) : (
													<Plus
														size={12}
														color="#65718c"
													/>
												)}
												<Text
													className={`font-mono text-[10px] ${picked ? "text-white" : "text-ink"}`}
												>
													{label.qr_value}
												</Text>
											</Pressable>
										);
									})}
								</View>
							</ScrollView>

							<View className="border-t border-line bg-canvas px-4 pb-6 pt-3">
								<Text className="mb-2 text-center text-xs font-lexend text-muted">
									{activePickedIds.length} QR code(s) selected
								</Text>
								<Pressable
									onPress={() => setQrGradeKey(null)}
									className="h-12 items-center justify-center rounded-xl bg-brand"
								>
									<Text className="text-sm font-lexend-semibold text-white">
										Done
									</Text>
								</Pressable>
							</View>
						</>
					) : (
						<>
							<View className="flex-row items-start justify-between px-5 pb-4">
								<View className="flex-1 pr-3">
									<Text className="text-lg font-lexend-bold text-brand">
										Select available batches
									</Text>
									<Text className="mt-1 text-xs font-lexend text-muted">
										Choose grades here; edit QR codes only
										when needed.
									</Text>
								</View>
								<Pressable
									onPress={closeBatchPicker}
									accessibilityLabel="Close batch selection"
								>
									<X size={22} color="#14204b" />
								</Pressable>
							</View>

							<View className="px-4 pb-3">
								<View className="h-11 flex-row items-center rounded-xl bg-[#eef1f7] px-3">
									<Search size={17} color="#65718c" />
									<TextInput
										value={batchSearch}
										onChangeText={setBatchSearch}
										placeholder="Find grade, product or batch"
										className="ml-2 flex-1 font-lexend text-ink"
									/>
								</View>
							</View>

							{isLoading ? (
								<ActivityIndicator
									className="mt-8"
									color="#0b218c"
								/>
							) : batchesError ? (
								<Text className="px-5 py-4 text-sm font-lexend text-red-600">
									{batchesError}
								</Text>
							) : filteredGroups.length === 0 ? (
								<Text className="mx-4 mt-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-lexend text-amber-800">
									{batchGroups.length === 0
										? "No web-printed batches are ready. Wait for QC approval and QR label printing in the web app."
										: "No batches match your search."}
								</Text>
							) : (
								<ScrollView
									className="flex-1 px-4"
									keyboardShouldPersistTaps="handled"
								>
									{filteredGroups.map((group) => {
										const expanded =
											expandedGroups.includes(group.key);
										const pickedGrades =
											group.grades.filter((grade) =>
												selectedGradeKeys.includes(
													grade.key,
												),
											);
										const pickedCount = pickedGrades.reduce(
											(total, grade) =>
												total +
												(selectedLabels[grade.key]
													?.length ?? 0),
											0,
										);
										return (
											<View
												key={group.key}
												className="mb-3 overflow-hidden rounded-xl border border-[#e6e9f2] bg-canvas"
											>
												<Pressable
													onPress={() =>
														setExpandedGroups(
															(current) =>
																current.includes(
																	group.key,
																)
																	? current.filter(
																			(
																				key,
																			) =>
																				key !==
																				group.key,
																		)
																	: [
																			...current,
																			group.key,
																		],
														)
													}
													accessibilityRole="button"
													accessibilityState={{
														expanded,
													}}
													className="flex-row items-center gap-3 px-3 py-3"
												>
													<ChevronDown
														size={17}
														color="#65718c"
														style={{
															transform: [
																{
																	rotate: expanded
																		? "0deg"
																		: "-90deg",
																},
															],
														}}
													/>
													<View className="flex-1">
														<Text className="font-mono text-xs font-lexend-semibold text-ink">
															{group.batchNumber}
														</Text>
														<Text className="mt-1 text-[10px] font-lexend text-muted">
															{
																group.grades
																	.length
															}{" "}
															grade(s) ·{" "}
															{group.available}{" "}
															available
														</Text>
													</View>
													{pickedCount > 0 ? (
														<Text className="rounded-full bg-[#e7f8f1] px-2 py-1 text-[10px] font-lexend-semibold text-[#087a5a]">
															{pickedCount}{" "}
															selected
														</Text>
													) : null}
												</Pressable>

												{expanded
													? group.grades.map(
															(grade) => {
																const selected =
																	selectedGradeKeys.includes(
																		grade.key,
																	);
																const loadingLabels =
																	loadingGradeKeys.includes(
																		grade.key,
																	);
																const pickedIds =
																	selectedLabels[
																		grade
																			.key
																	] ?? [];
																return (
																	<View
																		key={
																			grade.key
																		}
																		className="border-t border-[#e6e9f2]"
																	>
																		<View
																			className={`flex-row items-center gap-2 px-3 py-3 ${selected ? "bg-[#f7f8ff]" : ""}`}
																		>
																			<Pressable
																				onPress={() =>
																					toggleGrade(
																						grade,
																					)
																				}
																				disabled={
																					loadingLabels
																				}
																				accessibilityRole="button"
																				accessibilityState={{
																					selected,
																					disabled:
																						loadingLabels,
																				}}
																				className={`h-8 w-8 items-center justify-center rounded-lg border ${
																					selected
																						? "border-[#4f46e5] bg-[#4f46e5]"
																						: "border-[#dfe3ee] bg-white"
																				}`}
																			>
																				{loadingLabels ? (
																					<ActivityIndicator
																						size="small"
																						color="#0b218c"
																					/>
																				) : selected ? (
																					<Check
																						size={
																							16
																						}
																						color="#ffffff"
																					/>
																				) : (
																					<Plus
																						size={
																							16
																						}
																						color="#65718c"
																					/>
																				)}
																			</Pressable>

																			<View className="flex-1">
																				<Text
																					className="text-xs font-lexend-semibold text-ink"
																					numberOfLines={
																						1
																					}
																				>
																					{
																						grade.grade
																					}
																				</Text>
																				<Text
																					className="mt-1 text-[10px] font-lexend text-muted"
																					numberOfLines={
																						1
																					}
																				>
																					{grade.products.join(
																						", ",
																					)}
																				</Text>
																			</View>

																			<View className="items-end">
																				<Text className="text-xs font-lexend-semibold text-ink">
																					{
																						grade.available
																					}
																				</Text>
																				<Text className="text-[10px] font-lexend text-muted">
																					available
																				</Text>
																			</View>
																		</View>

																		{selected ? (
																			<View className="flex-row items-center justify-between border-t border-[#e6e9f2] px-3 py-2">
																				<Text className="text-[10px] font-lexend text-muted">
																					{
																						pickedIds.length
																					}{" "}
																					QR
																					code(s)
																					selected
																				</Text>
																				<Pressable
																					onPress={() =>
																						setQrGradeKey(
																							grade.key,
																						)
																					}
																					className="flex-row items-center gap-1 rounded-full bg-[#eef1f7] px-3 py-1.5"
																				>
																					<Text className="text-[10px] font-lexend-semibold text-brand">
																						Edit
																						QR
																						codes
																					</Text>
																					<ChevronDown
																						size={
																							13
																						}
																						color="#0b218c"
																						style={{
																							transform:
																								[
																									{
																										rotate: "-90deg",
																									},
																								],
																						}}
																					/>
																				</Pressable>
																			</View>
																		) : null}

																		{gradeErrors[
																			grade
																				.key
																		] ? (
																			<View className="flex-row items-center justify-between gap-2 bg-amber-50 px-3 py-2">
																				<Text className="flex-1 text-[10px] font-lexend text-amber-800">
																					{
																						gradeErrors[
																							grade
																								.key
																						]
																					}
																				</Text>
																				<Pressable
																					onPress={() =>
																						void loadGradeLabels(
																							grade,
																						)
																					}
																					disabled={
																						loadingLabels
																					}
																				>
																					<Text className="text-xs font-lexend-semibold text-brand">
																						Retry
																					</Text>
																				</Pressable>
																			</View>
																		) : null}
																	</View>
																);
															},
														)
													: null}
											</View>
										);
									})}
								</ScrollView>
							)}

							<View className="border-t border-line bg-canvas px-4 pb-6 pt-3">
								<Text className="mb-2 text-center text-xs font-lexend text-muted">
									{selectedCount} QR code(s) selected across{" "}
									{selectedGradeKeys.length} grade(s)
								</Text>
								<Pressable
									onPress={closeBatchPicker}
									className="h-12 items-center justify-center rounded-xl bg-brand"
								>
									<Text className="text-sm font-lexend-semibold text-white">
										Done
									</Text>
								</Pressable>
							</View>
						</>
					)}
				</View>
			</Modal>
		</WorkflowShell>
	);
}

function SchedulePicker({
	value,
	onChange,
}: {
	value: Date | null;
	onChange: (date: Date) => void;
}) {
	const [visible, setVisible] = useState(false);
	const [step, setStep] = useState<"date" | "time">("date");
	const [draft, setDraft] = useState(() => new Date());
	const [visibleMonth, setVisibleMonth] = useState(() => {
		const now = new Date();
		return new Date(now.getFullYear(), now.getMonth(), 1);
	});
	const today = new Date();
	today.setHours(0, 0, 0, 0);

	const weeks = useMemo(() => {
		const year = visibleMonth.getFullYear();
		const month = visibleMonth.getMonth();
		const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
		const dayCount = new Date(year, month + 1, 0).getDate();
		const cellCount = Math.ceil((firstWeekday + dayCount) / 7) * 7;
		const days = Array.from({ length: cellCount }, (_, index) => {
			const day = index - firstWeekday + 1;
			return day < 1 || day > dayCount
				? null
				: new Date(year, month, day);
		});
		const result: Array<Array<Date | null>> = [];
		for (let index = 0; index < days.length; index += 7) {
			result.push(days.slice(index, index + 7));
		}
		return result;
	}, [visibleMonth]);

	const openPicker = () => {
		const initial = value ? new Date(value) : new Date();
		initial.setSeconds(0, 0);
		setDraft(initial);
		setVisibleMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
		setStep("date");
		setVisible(true);
	};

	const changeDraft = (update: (date: Date) => void) => {
		setDraft((current) => {
			const next = new Date(current);
			update(next);
			return next;
		});
	};

	const changeHour = (amount: number) => {
		changeDraft((date) => {
			const periodOffset = date.getHours() >= 12 ? 12 : 0;
			const hour = date.getHours() % 12;
			date.setHours(periodOffset + ((hour + amount + 12) % 12));
		});
	};

	const changeMonth = (amount: number) => {
		setVisibleMonth(
			(current) =>
				new Date(current.getFullYear(), current.getMonth() + amount, 1),
		);
	};

	const selectToday = () => {
		const now = new Date();
		setVisibleMonth(new Date(now.getFullYear(), now.getMonth(), 1));
		changeDraft((date) => {
			date.setFullYear(now.getFullYear(), now.getMonth(), now.getDate());
		});
	};

	const monthIsCurrentOrEarlier =
		visibleMonth.getFullYear() < today.getFullYear() ||
		(visibleMonth.getFullYear() === today.getFullYear() &&
			visibleMonth.getMonth() <= today.getMonth());
	const monthLabel = visibleMonth.toLocaleDateString(undefined, {
		month: "long",
		year: "numeric",
	});
	const dateLabel = value
		? `${value.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} · ${value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
		: "Choose date and time";

	return (
		<View className="mt-4">
			<Text className="mb-2 text-[11px] font-lexend-semibold tracking-wide text-[#65718c]">
				SCHEDULED DISPATCH *
			</Text>
			<Pressable
				onPress={openPicker}
				accessibilityRole="button"
				className="h-12 flex-row items-center gap-3 rounded-xl border border-[#dfe3ee] bg-canvas px-4"
			>
				<CalendarDays size={18} color="#65718c" />
				<Text
					className={`flex-1 font-lexend ${value ? "text-ink" : "text-muted"}`}
					numberOfLines={1}
				>
					{dateLabel}
				</Text>
				<ChevronDown size={18} color="#65718c" />
			</Pressable>

			<Modal
				visible={visible}
				animationType="slide"
				onRequestClose={() => setVisible(false)}
			>
				<View className="flex-1 bg-canvas pt-12">
					<View className="flex-row items-center justify-between px-5 pb-5">
						<View>
							<Text className="text-lg font-lexend-bold text-brand">
								Schedule dispatch
							</Text>
							<Text className="mt-1 text-xs font-lexend text-muted">
								{step === "date"
									? "1 of 2 · Choose a date"
									: "2 of 2 · Choose a time"}
							</Text>
						</View>
						<Pressable
							onPress={() => setVisible(false)}
							accessibilityLabel="Close schedule picker"
						>
							<X size={22} color="#14204b" />
						</Pressable>
					</View>

					{step === "date" ? (
						<View className="mx-4 rounded-2xl border border-[#e6e9f2] bg-white p-4">
							<View className="mb-5 flex-row items-center justify-between">
								<Pressable
									onPress={() => changeMonth(-1)}
									disabled={monthIsCurrentOrEarlier}
									accessibilityLabel="Previous month"
									className="h-10 w-10 items-center justify-center rounded-full bg-[#eef1f7] disabled:opacity-40"
								>
									<ChevronLeft size={20} color="#14204b" />
								</Pressable>
								<Text className="text-base font-lexend-semibold text-ink">
									{monthLabel}
								</Text>
								<Pressable
									onPress={() => changeMonth(1)}
									accessibilityLabel="Next month"
									className="h-10 w-10 items-center justify-center rounded-full bg-[#eef1f7]"
								>
									<ChevronRight size={20} color="#14204b" />
								</Pressable>
							</View>

							<View className="mb-3 flex-row justify-end">
								<Pressable
									onPress={selectToday}
									accessibilityRole="button"
									className="rounded-full bg-[#eef1f7] px-4 py-2"
								>
									<Text className="text-xs font-lexend-semibold text-brand">
										Today
									</Text>
								</Pressable>
							</View>

							<View className="mb-2 flex-row">
								{["M", "T", "W", "T", "F", "S", "S"].map(
									(day, index) => (
										<Text
											key={`${day}-${index}`}
											className="flex-1 text-center text-xs font-lexend-semibold text-muted"
										>
											{day}
										</Text>
									),
								)}
							</View>
							<View className="gap-1">
								{weeks.map((week, weekIndex) => (
									<View
										key={`week-${weekIndex}`}
										className="flex-row"
									>
										{week.map((date, dayIndex) => {
											if (!date) {
												return (
													<View
														key={`empty-${weekIndex}-${dayIndex}`}
														className="h-10 flex-1"
													/>
												);
											}
											const isPast = date < today;
											const isSelected =
												date.getFullYear() ===
													draft.getFullYear() &&
												date.getMonth() ===
													draft.getMonth() &&
												date.getDate() ===
													draft.getDate();
											return (
												<Pressable
													key={date.toISOString()}
													onPress={() =>
														changeDraft(
															(current) => {
																current.setFullYear(
																	date.getFullYear(),
																	date.getMonth(),
																	date.getDate(),
																);
															},
														)
													}
													disabled={isPast}
													accessibilityRole="button"
													accessibilityState={{
														selected: isSelected,
														disabled: isPast,
													}}
													className={`h-10 flex-1 items-center justify-center rounded-full ${
														isSelected
															? "bg-brand"
															: isPast
																? "opacity-30"
																: "bg-transparent"
													}`}
												>
													<Text
														className={`text-sm font-lexend ${isSelected ? "text-white" : "text-ink"}`}
													>
														{date.getDate()}
													</Text>
												</Pressable>
											);
										})}
									</View>
								))}
							</View>
						</View>
					) : (
						<View className="mx-4 rounded-2xl border border-[#e6e9f2] bg-white p-5">
							<View className="mb-6 flex-row items-center justify-center gap-2 rounded-xl bg-[#eef1f7] p-3">
								<CalendarDays size={16} color="#65718c" />
								<Text className="font-lexend text-sm text-ink">
									{draft.toLocaleDateString(undefined, {
										weekday: "long",
										month: "long",
										day: "numeric",
									})}
								</Text>
							</View>

							<View className="flex-row items-center gap-3">
								<View className="flex-1 items-center rounded-xl bg-[#f7f8fb] px-2 py-4">
									<Text className="mb-3 text-[10px] font-lexend-semibold tracking-wide text-muted">
										HOUR
									</Text>
									<View className="flex-row items-center gap-2">
										<Pressable
											onPress={() => changeHour(-1)}
											accessibilityLabel="Previous hour"
											className="h-9 w-9 items-center justify-center rounded-lg bg-white"
										>
											<Minus size={16} color="#14204b" />
										</Pressable>
										<Text className="w-10 text-center text-2xl font-lexend-bold text-ink">
											{String(
												draft.getHours() % 12 || 12,
											).padStart(2, "0")}
										</Text>
										<Pressable
											onPress={() => changeHour(1)}
											accessibilityLabel="Next hour"
											className="h-9 w-9 items-center justify-center rounded-lg bg-white"
										>
											<Plus size={16} color="#14204b" />
										</Pressable>
									</View>
								</View>

								<Text className="text-xl font-lexend-bold text-muted">
									:
								</Text>

								<View className="flex-1 items-center rounded-xl bg-[#f7f8fb] px-2 py-4">
									<Text className="mb-3 text-[10px] font-lexend-semibold tracking-wide text-muted">
										MINUTE
									</Text>
									<View className="flex-row items-center gap-2">
										<Pressable
											onPress={() =>
												changeDraft((date) =>
													date.setMinutes(
														date.getMinutes() - 5,
													),
												)
											}
											accessibilityLabel="Previous five minutes"
											className="h-9 w-9 items-center justify-center rounded-lg bg-white"
										>
											<Minus size={16} color="#14204b" />
										</Pressable>
										<Text className="w-10 text-center text-2xl font-lexend-bold text-ink">
											{String(
												draft.getMinutes(),
											).padStart(2, "0")}
										</Text>
										<Pressable
											onPress={() =>
												changeDraft((date) =>
													date.setMinutes(
														date.getMinutes() + 5,
													),
												)
											}
											accessibilityLabel="Next five minutes"
											className="h-9 w-9 items-center justify-center rounded-lg bg-white"
										>
											<Plus size={16} color="#14204b" />
										</Pressable>
									</View>
								</View>
							</View>

							<Pressable
								onPress={() =>
									changeDraft((date) =>
										date.setHours(
											(date.getHours() + 12) % 24,
										),
									)
								}
								accessibilityRole="button"
								className="mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-[#eef1f7] py-3"
							>
								<Clock size={16} color="#65718c" />
								<Text className="font-lexend-semibold text-brand">
									{draft.getHours() >= 12 ? "PM" : "AM"} · Tap
									to switch
								</Text>
							</Pressable>
						</View>
					)}

					<View className="mt-auto flex-row gap-3 border-t border-line px-4 pb-8 pt-4">
						{step === "date" ? (
							<>
								<Pressable
									onPress={() => setVisible(false)}
									className="h-12 flex-1 items-center justify-center rounded-xl bg-[#eef1f7]"
								>
									<Text className="font-lexend-semibold text-ink">
										Cancel
									</Text>
								</Pressable>
								<Pressable
									onPress={() => setStep("time")}
									className="h-12 flex-1 items-center justify-center rounded-xl bg-brand"
								>
									<Text className="font-lexend-semibold text-white">
										Choose time
									</Text>
								</Pressable>
							</>
						) : (
							<>
								<Pressable
									onPress={() => setStep("date")}
									className="h-12 flex-1 flex-row items-center justify-center gap-1 rounded-xl bg-[#eef1f7]"
								>
									<ChevronLeft size={17} color="#14204b" />
									<Text className="font-lexend-semibold text-ink">
										Back
									</Text>
								</Pressable>
								<Pressable
									onPress={() => {
										onChange(draft);
										setVisible(false);
									}}
									className="h-12 flex-1 items-center justify-center rounded-xl bg-brand"
								>
									<Text className="font-lexend-semibold text-white">
										Confirm schedule
									</Text>
								</Pressable>
							</>
						)}
					</View>
				</View>
			</Modal>
		</View>
	);
}

function Field({
	label,
	value,
	onChange,
	// placeholder,
	icon,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	placeholder: string;
	icon?: ReactNode;
}) {
	return (
		<View className="mt-4">
			<Text className="mb-2 text-[11px] font-lexend-semibold tracking-wide text-[#65718c]">
				{label}
			</Text>
			<TextInput
				value={value}
				onChangeText={onChange}
				// placeholder={placeholder}
				className="h-12 rounded-xl border border-[#dfe3ee] bg-canvas px-4 font-lexend text-ink"
			/>
			{icon ? (
				<View className="absolute bottom-3 right-3">{icon}</View>
			) : null}
		</View>
	);
}

function PickerModal<T>({
	visible,
	title,
	onClose,
	data,
	keyExtractor,
	renderLabel,
	onSelect,
}: {
	visible: boolean;
	title: string;
	onClose: () => void;
	data: T[];
	keyExtractor: (item: T) => string;
	renderLabel: (item: T) => string;
	onSelect: (item: T) => void;
}) {
	return (
		<Modal visible={visible} animationType="slide" onRequestClose={onClose}>
			<View className="flex-1 bg-canvas pt-12">
				<View className="flex-row items-center justify-between px-5 pb-3">
					<Text className="text-lg font-lexend-bold text-brand">
						{title}
					</Text>
					<Pressable onPress={onClose}>
						<Text className="text-sm font-lexend-semibold text-brand">
							Close
						</Text>
					</Pressable>
				</View>
				<FlatList
					data={data}
					keyExtractor={keyExtractor}
					renderItem={({ item }) => (
						<Pressable
							onPress={() => onSelect(item)}
							className="border-b border-[#e6e9f2] px-5 py-3"
						>
							<Text className="text-sm font-lexend text-ink">
								{renderLabel(item)}
							</Text>
						</Pressable>
					)}
				/>
			</View>
		</Modal>
	);
}
