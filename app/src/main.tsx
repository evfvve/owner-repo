import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp } from './lib/store';
import { Layout } from './components/Layout';
import { Login, Onboarding } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Properties, PropertyDetail } from './pages/Properties';
import { Renters } from './pages/Renters';
import { Tracker } from './pages/Tracker';
import { Tasks } from './pages/Tasks';
import { Settings } from './pages/Settings';
import { Bank } from './pages/Bank';
import { Meters } from './pages/Meters';
import { Costs } from './pages/Costs';
import { Radar } from './pages/Radar';
import { Adjust } from './pages/Adjust';
import { Docs } from './pages/Docs';
import { Letters } from './pages/Letters';
import { Reports } from './pages/Reports';
import { Calculator } from './pages/Calculator';
import { Messages } from './pages/Messages';
import { Automations } from './pages/Automations';
import { Assistant } from './pages/Assistant';

function Loading({ text = 'Wird geladen …' }: { text?: string }) {
  return <div className="grid min-h-full place-items-center text-sm text-mu"><div className="flex flex-col items-center gap-3"><img src="./logo.png" alt="" className="h-12 animate-pulse" />{text}</div></div>;
}

function Shell() {
  const { session, ready, orgs, org, loading, error, reload, data } = useApp();
  if (!ready) return <Loading />;
  if (!session) return <Login />;
  if (!orgs.length) return <Onboarding />;
  if (!org) return <Loading />;
  return (
    <Layout>
      {error && <div className="card mb-4 flex flex-wrap items-center justify-between gap-2 border-ac/40 p-3 text-sm text-ac">{error}<button className="btn btn-s" onClick={reload}>Erneut laden</button></div>}
      {loading && !data.properties.length && !error ? <Loading /> : (
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/objekte" element={<Properties />} />
          <Route path="/objekte/:id" element={<PropertyDetail />} />
          <Route path="/mieter" element={<Renters />} />
          <Route path="/miet-tracker" element={<Tracker />} />
          <Route path="/vorgaenge" element={<Tasks />} />
          <Route path="/einstellungen" element={<Settings />} />
          <Route path="/bank" element={<Bank />} />
          <Route path="/zaehler" element={<Meters />} />
          <Route path="/nebenkosten" element={<Costs />} />
          <Route path="/mietradar" element={<Radar />} />
          <Route path="/mietanpassungen" element={<Adjust />} />
          <Route path="/dokumente" element={<Docs />} />
          <Route path="/briefe" element={<Letters />} />
          <Route path="/berichte" element={<Reports />} />
          <Route path="/investitionsrechner" element={<Calculator />} />
          <Route path="/nachrichten" element={<Messages />} />
          <Route path="/automationen" element={<Automations />} />
          <Route path="/ki" element={<Assistant />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </Layout>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <HashRouter><Shell /></HashRouter>
    </AppProvider>
  </React.StrictMode>,
);
