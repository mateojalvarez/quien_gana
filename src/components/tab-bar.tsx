// Barra inferior propia, en píldora, como el mockup. No es el BottomTabBar de
// React Navigation: nada nativo de iOS entra acá.

import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, View } from 'react-native';

import { t } from '@/i18n';
import { Icon, type IconName } from '@/components/icons';
import { haptic } from '@/lib/haptics';
import { TAB_BAR_MAX } from '@/theme/layout';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Alto de la barra más el aire de abajo: lo que cada pestaña deja libre al final. */
export const TAB_BAR_SPACE = 110;

const ICONOS: Record<string, { icon: IconName; label: string }> = {
  index: { icon: 'home', label: t('Inicio', 'Home') },
  juegos: { icon: 'grid', label: t('Juegos', 'Games') },
  grupos: { icon: 'users', label: t('Grupos', 'Groups') },
  perfil: { icon: 'user', label: t('Perfil', 'Profile') },
};

export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { c } = useTheme();

  return (
    // En iPad la píldora no se estira a todo el ancho: queda centrada con un tope.
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: insets.bottom + space.md, alignItems: 'center' }}
    >
      <View
        style={{
          width: '100%',
          maxWidth: TAB_BAR_MAX,
          height: 64,
          borderRadius: radius.pill,
          backgroundColor: c.inverseBg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 6,
        }}
      >
        {state.routes.map((route, i) => {
          const meta = ICONOS[route.name];
          if (!meta) return null;
          return (
            <TabButton
              key={route.key}
              icon={meta.icon}
              label={meta.label}
              active={state.index === i}
              onPress={() => navigateToTab(route.key)}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? c.bg : 'transparent',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={22} color={active ? c.ink : c.inverseInk} />
    </Pressable>
  );
}
