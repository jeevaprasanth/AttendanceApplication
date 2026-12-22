import React from 'react';
import GlobalPageLoader from './GlobalPageLoader.jsx';

export default function SplashScreen({ fadingOut = false }) {
  return <GlobalPageLoader fadingOut={fadingOut} label="Launching AttendFlow Enterprise Workforce Suite" />;
}
