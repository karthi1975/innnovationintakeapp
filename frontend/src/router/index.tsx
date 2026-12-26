// First: it must listen before a router does (see the file).
import '../hooks/beforeBack.ts';
import { createBrowserRouter } from 'react-router';
import { routes } from './routes.tsx';

export const createAppRouter = () => createBrowserRouter(routes);
