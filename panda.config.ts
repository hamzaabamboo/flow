import { defineConfig } from '@pandacss/dev';
import { createPreset } from '@park-ui/panda-preset';
import blue from '@park-ui/panda-preset/colors/blue';
import neutral from '@park-ui/panda-preset/colors/neutral';
import red from '@park-ui/panda-preset/colors/red';
import green from '@park-ui/panda-preset/colors/green';
import yellow from '@park-ui/panda-preset/colors/yellow';
import orange from '@park-ui/panda-preset/colors/orange';
import purple from '@park-ui/panda-preset/colors/purple';
import pink from '@park-ui/panda-preset/colors/pink';
import teal from '@park-ui/panda-preset/colors/teal';
import cyan from '@park-ui/panda-preset/colors/cyan';

const PHONE_TARGET = '11';

const tapSize = (desktop: string) => ({
  h: { base: PHONE_TARGET, md: desktop },
  minW: { base: PHONE_TARGET, md: desktop }
});

export default defineConfig({
  preflight: true,
  presets: [
    '@pandacss/preset-base',
    createPreset({
      accentColor: blue,
      grayColor: neutral,
      radius: 'md'
    })
  ],

  include: ['./src/**/*.{js,jsx,ts,tsx,astro}'],
  exclude: [],

  theme: {
    extend: {
      tokens: {
        fonts: {
          body: {
            value: [
              '-apple-system',
              'BlinkMacSystemFont',
              '"Hiragino Sans"',
              '"Noto Sans JP"',
              '"Yu Gothic UI"',
              '"Segoe UI"',
              'system-ui',
              'sans-serif',
              '"Apple Color Emoji"',
              '"Segoe UI Emoji"'
            ]
          }
        },
        colors: {
          work: {
            50: { value: '#eff6ff' },
            100: { value: '#dbeafe' },
            200: { value: '#bfdbfe' },
            300: { value: '#93c5fd' },
            400: { value: '#60a5fa' },
            500: { value: '#3b82f6' },
            600: { value: '#2563eb' },
            700: { value: '#1d4ed8' },
            800: { value: '#1e40af' },
            900: { value: '#1e3a8a' }
          },
          personal: {
            50: { value: '#fdf4ff' },
            100: { value: '#fae8ff' },
            200: { value: '#f5d0fe' },
            300: { value: '#f0abfc' },
            400: { value: '#e879f9' },
            500: { value: '#d946ef' },
            600: { value: '#c026d3' },
            700: { value: '#a21caf' },
            800: { value: '#86198f' },
            900: { value: '#701a75' }
          },
          // Add color palettes
          red: {
            ...red.tokens
          },
          green: {
            ...green.tokens
          },
          yellow: {
            ...yellow.tokens
          },
          orange: {
            ...orange.tokens
          },
          purple: {
            ...purple.tokens
          },
          pink: {
            ...pink.tokens
          },
          teal: {
            ...teal.tokens
          },
          cyan: {
            ...cyan.tokens
          }
        }
      },
      semanticTokens: {
        colors: {
          'space.work': { value: '{colors.work.500}' },
          'space.personal': { value: '{colors.personal.500}' },
          fg: {
            subtle: { value: { _light: '{colors.gray.light.11}', _dark: '{colors.gray.dark.11}' } }
          },
          // White text on step 9 stays under 4.5:1, and so does step 11 on the tinted steps
          blue: {
            default: { value: '{colors.blue.light.11}' },
            emphasized: { value: '#0b64b3' },
            11: { value: { _light: '#0b64b3', _dark: '{colors.blue.dark.11}' } },
            text: { value: { _light: '#0b64b3', _dark: '{colors.blue.dark.a11}' } }
          },
          // Add semantic tokens for colors
          red: {
            ...red.semanticTokens,
            default: { value: '{colors.red.light.11}' },
            emphasized: { value: '#b3262b' }
          },
          green: {
            ...green.semanticTokens,
            default: { value: '{colors.green.light.11}' }
          },
          yellow: {
            ...yellow.semanticTokens
          },
          orange: {
            ...orange.semanticTokens,
            default: { value: '{colors.orange.light.11}' },
            11: { value: { _light: '#b34400', _dark: '{colors.orange.dark.11}' } },
            text: { value: { _light: '#b34400', _dark: '{colors.orange.dark.a11}' } }
          },
          purple: {
            ...purple.semanticTokens,
            emphasized: { value: '{colors.purple.light.10}' }
          },
          pink: {
            ...pink.semanticTokens
          },
          teal: {
            ...teal.semanticTokens
          },
          cyan: {
            ...cyan.semanticTokens
          }
        }
      },
      recipes: {
        button: {
          variants: { size: { xs: tapSize('8'), sm: tapSize('9'), md: tapSize('10') } }
        },
        input: {
          variants: { size: { sm: tapSize('9'), md: tapSize('10') } }
        }
      },
      slotRecipes: {
        card: {
          base: {
            root: {
              borderColor: 'border.subtle',
              borderWidth: '1px',
              boxShadow: 'none'
            },
            header: { p: '4' },
            body: { pb: '4', px: '4' },
            footer: { pb: '4', px: '4' },
            title: { textStyle: 'md' }
          }
        },
        menu: {
          base: {
            content: { minW: '40', maxW: 'calc(100vw - 16px)', width: 'auto' }
          },
          variants: {
            size: { md: { item: { h: { base: PHONE_TARGET, md: '10' } } } }
          }
        },
        select: {
          base: {
            // Above dialogs, which the list leaves so that it is not cut off
            content: {
              zIndex: 'popover',
              maxW: 'calc(100vw - 16px)',
              maxH: 'var(--available-height)',
              overflowY: 'auto'
            },
            item: { flexShrink: '0', py: '1', overflowWrap: 'anywhere' }
          },
          variants: {
            size: {
              sm: {
                trigger: tapSize('9'),
                item: { height: 'auto', minH: { base: PHONE_TARGET, md: '9' } }
              },
              md: {
                trigger: tapSize('10'),
                item: { height: 'auto', minH: { base: PHONE_TARGET, md: '10' } }
              }
            }
          }
        },
        checkbox: {
          base: {
            root: { minH: { base: PHONE_TARGET, md: '0' } }
          }
        },
        radioButtonGroup: {
          variants: {
            size: { sm: { item: tapSize('9') }, md: { item: tapSize('10') } }
          }
        },
        datePicker: {
          base: {
            content: {
              zIndex: 'popover',
              width: { base: '324px', md: '344px' },
              maxW: 'calc(100vw - 16px)',
              p: { base: '2', md: '4' }
            },
            table: { borderSpacing: { base: '0', md: '1' }, m: { base: '0', md: '-1' } },
            tableCellTrigger: {
              mdDown: {
                display: 'inline-flex',
                justifyContent: 'center',
                alignItems: 'center',
                minH: PHONE_TARGET
              },
              // The mark under today lies on the day below and must not take its clicks
              _today: { _before: { pointerEvents: 'none' } }
            }
          }
        },
        dialog: {
          base: {
            backdrop: {
              backdropFilter: 'none',
              background: { _light: 'black.a7', _dark: 'black.a9' }
            },
            positioner: {
              alignItems: { base: 'flex-end', md: 'center' }
            },
            content: {
              borderBottomRadius: { base: '0', md: 'l3' },
              maxH: { base: '92dvh', md: 'calc(100dvh - 48px)' },
              minW: { base: '0', md: 'sm' },
              overflowY: 'auto',
              pb: { base: 'env(safe-area-inset-bottom)', md: '0' },
              width: { base: '100%', md: 'auto' }
            }
          }
        }
      },
      keyframes: {
        spin: {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' }
        },
        slideDown: {
          from: {
            opacity: '0',
            transform: 'translateY(-20px)'
          },
          to: {
            opacity: '1',
            transform: 'translateY(0)'
          }
        },
        pulse: {
          '0%, 100%': {
            opacity: '0.8',
            transform: 'scale(1)'
          },
          '50%': {
            opacity: '1',
            transform: 'scale(1.05)'
          }
        },
        float: {
          '0%, 100%': {
            transform: 'translateY(0px)'
          },
          '50%': {
            transform: 'translateY(-10px)'
          }
        },
        fadeInUp: {
          from: {
            opacity: '0',
            transform: 'translateY(20px)'
          },
          to: {
            opacity: '1',
            transform: 'translateY(0)'
          }
        },
        scaleIn: {
          from: {
            opacity: '0',
            transform: 'scale(0.95)'
          },
          to: {
            opacity: '1',
            transform: 'scale(1)'
          }
        },
        shimmer: {
          '0%': {
            backgroundPosition: '-1000px 0'
          },
          '100%': {
            backgroundPosition: '1000px 0'
          }
        }
      }
    }
  },

  jsxFramework: 'react',

  // The output directory for your css system
  outdir: './styled-system',

  importMap: {
    css: 'styled-system/css',
    recipes: 'styled-system/recipes',
    patterns: 'styled-system/patterns',
    jsx: 'styled-system/jsx'
  },

  conditions: {
    extend: {
      dark: ['&.dark, .dark &'],
      light: ['&.light, .light &']
    }
  },

  globalCss: {
    html: {
      height: '100%'
    },
    'html.light': {
      colorScheme: 'light'
    },
    'html.dark': {
      colorScheme: 'dark'
    },
    body: {
      margin: 0,
      fontFamily: 'body',
      WebkitFontSmoothing: 'antialiased',
      MozOsxFontSmoothing: 'grayscale',
      bg: 'bg.canvas',
      color: 'fg.default',
      height: '100%'
    },
    '*': {
      boxSizing: 'border-box'
    },
    'a, button, [role=button], [role=tab], [role=menuitem], [role=checkbox], input, select, textarea':
      {
        transitionProperty: 'background-color, border-color, color, fill, stroke, box-shadow',
        transitionDuration: '120ms',
        transitionTimingFunction: 'ease-out'
      },
    '@media (prefers-reduced-motion: reduce)': {
      '*, *::before, *::after': {
        animationDuration: '0.01ms !important',
        animationIterationCount: '1 !important',
        transitionDuration: '0.01ms !important'
      }
    },
    '*:focus-visible': {
      outline: '2px solid {colors.accent.default}',
      outlineOffset: '2px'
    },
    '[data-space=work]': {
      colorPalette: 'blue'
    },
    '[data-space=personal]': {
      colorPalette: 'purple'
    },
    '[data-priority=urgent]': {
      colorPalette: 'red'
    },
    '[data-priority=high]': {
      colorPalette: 'orange'
    },
    '[data-priority=medium]': {
      colorPalette: 'yellow'
    },
    '[data-priority=low]': {
      colorPalette: 'gray'
    },
    '[data-priority=none]': {
      colorPalette: 'gray'
    },
    '[data-session-type=work]': {
      colorPalette: 'red'
    },
    '[data-session-type=short-break]': {
      colorPalette: 'green'
    },
    '[data-session-type=long-break]': {
      colorPalette: 'blue'
    },
    '[data-variant=danger]': {
      colorPalette: 'red'
    },
    '[data-variant=info]': {
      colorPalette: 'blue'
    },
    '[data-calendar-color=blue]': {
      colorPalette: 'blue'
    },
    '[data-calendar-color=green]': {
      colorPalette: 'green'
    },
    '[data-calendar-color=purple]': {
      colorPalette: 'purple'
    },
    '[data-calendar-color=orange]': {
      colorPalette: 'orange'
    },
    '[data-calendar-color=red]': {
      colorPalette: 'red'
    },
    '[data-calendar-color=pink]': {
      colorPalette: 'pink'
    },
    '[data-calendar-color=teal]': {
      colorPalette: 'teal'
    },
    '[data-calendar-color=cyan]': {
      colorPalette: 'cyan'
    }
  },

  lightningcss: true,
  minify: process.env.NODE_ENV === 'production',
  hash:
    process.env.NODE_ENV === 'production'
      ? {
          className: true,
          cssVar: true
        }
      : false,
  hooks: {}
});
