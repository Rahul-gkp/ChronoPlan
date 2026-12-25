import React,{Component,ErrorInfo,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {APP_BASE_PATH,pathInApp} from './runtimePaths';
import './styles.css';
class ErrorBoundary extends Component<{children:ReactNode},{error:Error|null}>{
 state={error:null as Error|null};
 static getDerivedStateFromError(error:Error){return {error}}
 componentDidCatch(error:Error,info:ErrorInfo){console.error('ChronoPlan rendering error',error,info.componentStack)}
 render(){if(this.state.error)return <div className="centered"><div className="card centered-card"><h1>Something went wrong</h1><p>{this.state.error.message}</p><button onClick={()=>location.reload()}>Reload ChronoPlan</button></div></div>;return this.props.children}
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>);
if(import.meta.env.PROD&&'serviceWorker' in navigator){window.addEventListener('load',()=>{void navigator.serviceWorker.register(pathInApp('sw.js'),{scope:APP_BASE_PATH}).catch(e=>console.warn('Offline shell unavailable',e))})}
