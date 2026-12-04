import { View, Text } from 'react-native';
import { Check } from 'lucide-react-native';

const STEPS = [
  { n: 1, label: 'Select' },
  { n: 2, label: 'Quantity' },
  { n: 3, label: 'Details' },
  { n: 4, label: 'Preview' },
];

export function BatchStepper({ active }: { active: number }) {
  // Column centres sit at 12.5%, 37.5%, 62.5% and 87.5% of the row.
  const lineLeft = '12.5%';
  const lineRight = '12.5%';
  const progressWidth = `${Math.max(0, active - 1) * 25}%`;

  return (
    <View className="relative mt-5">
      <View
        style={{ position: 'absolute', top: 14, left: lineLeft, right: lineRight, height: 4 }}
        className="bg-[#dfe3ee]"
      />
      <View
        style={{ position: 'absolute', top: 14, left: lineLeft, width: progressWidth, height: 4 }}
        className="bg-[#0ba178]"
      />
      <View className="flex-row">
        {STEPS.map((step) => {
          const done = step.n < active;
          const current = step.n === active;
          return (
            <View key={step.n} className="flex-1 items-center">
              <View
                className={`h-8 w-8 items-center justify-center rounded-full ${
                  done || current ? 'bg-[#0ba178]' : 'bg-[#cfd4e0]'
                }`}>
                <Check size={16} color={done || current ? '#ffffff' : '#9aa1b4'} />
              </View>
              <Text
                className={`mt-2 text-center text-[11px] font-lexend-semibold ${
                  current ? 'text-brand' : 'text-[#9aa1b4]'
                }`}>
                Step {step.n}
                {'\n'}
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
