/** @type {import('tailwindcss').Config} */
module.exports = {
	darkMode: ['class'],
	content: [
		'./pages/**/*.{ts,tsx}',
		'./components/**/*.{ts,tsx}',
		'./app/**/*.{ts,tsx}',
		'./src/**/*.{ts,tsx}',
	],
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px',
			},
		},
		extend: {
			colors: {
				primary: {
					50: '#E6F0FF',
					500: '#0066FF',
					600: '#0052CC',
					900: '#003D99',
				},
				neutral: {
					50: '#FAFAFA',
					100: '#F5F5F5',
					200: '#E5E5E5',
					500: '#A3A3A3',
					700: '#404040',
					900: '#171717',
				},
				success: '#10B981',
				warning: {
					DEFAULT: '#F59E0B',
					500: '#F59E0B',
					600: '#D97706',
				},
				error: '#EF4444',
			},
			fontFamily: {
				sans: ["'Inter'", '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
				mono: ["'JetBrains Mono'", "'Fira Code'", 'monospace'],
			},
			fontSize: {
				hero: ['64px', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
				title: ['48px', { lineHeight: '1.2', letterSpacing: '-0.01em' }],
				subtitle: ['24px', { lineHeight: '1.6' }],
			},
			borderRadius: {
				lg: '12px',
				xl: '16px',
				'2xl': '24px',
			},
			boxShadow: {
				card: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
				lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
			},
			keyframes: {
				'fade-in-up': {
					'0%': { opacity: '0', transform: 'translateY(20px)' },
					'100%': { opacity: '1', transform: 'translateY(0)' },
				},
				spin: {
					from: { transform: 'rotate(0deg)' },
					to: { transform: 'rotate(360deg)' },
				},
			},
			animation: {
				'fade-in-up': 'fade-in-up 0.5s cubic-bezier(0.2, 0, 0, 1)',
				spin: 'spin 1s linear infinite',
			},
		},
	},
	plugins: [require('tailwindcss-animate')],
}
