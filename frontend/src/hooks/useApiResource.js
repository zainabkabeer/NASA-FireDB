import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Loads data from an async loader with cancellation, stale-response
 * protection, optional polling and an explicit refresh that bypasses the
 * client cache.
 *
 * loader receives { signal, force } and should pass both to the API helper.
 *
 * Data is always tied to the current dependency key. When a database, filter,
 * page or date dependency changes, the previous result is hidden immediately
 * and the new request starts, so a page can never show data from an old query.
 * Manual refresh and polling retain the result for the current key.
 */
export function useApiResource(loader, dependencies = [], options = {}) {
  const { immediate = true, refreshMs = 0 } = options;
  const depsKey = JSON.stringify(dependencies);

  const [state, setState] = useState({
    key: depsKey,
    data: null,
    loading: immediate,
    error: ""
  });

  const loaderRef = useRef(loader);
  const controllerRef = useRef(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    loaderRef.current = loader;
  }, [loader]);

  const run = useCallback(
    async ({ force = false, keepData = false } = {}) => {
      if (controllerRef.current) {
        controllerRef.current.abort();
      }

      const controller = new AbortController();
      controllerRef.current = controller;
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      const requestKey = depsKey;

      if (mountedRef.current) {
        setState((previous) => {
          const sameKey = previous.key === requestKey;
          return {
            key: requestKey,
            data: sameKey && keepData ? previous.data : null,
            loading: true,
            error: ""
          };
        });
      }

      try {
        const result = await loaderRef.current({
          signal: controller.signal,
          force
        });

        if (requestIdRef.current !== requestId || controller.signal.aborted) {
          return null;
        }

        setState({
          key: requestKey,
          data: result,
          loading: false,
          error: ""
        });
        return result;
      } catch (err) {
        if (controller.signal.aborted || requestIdRef.current !== requestId) {
          return null;
        }

        setState((previous) => ({
          key: requestKey,
          data: previous.key === requestKey ? previous.data : null,
          loading: false,
          error: err?.message || "Unable to load data."
        }));
        return null;
      }
    },
    [depsKey]
  );

  const reload = useCallback(
    (reloadOptions = {}) =>
      run({ force: true, keepData: true, ...reloadOptions }),
    [run]
  );

  useEffect(() => {
    mountedRef.current = true;

    if (immediate) {
      run({ keepData: false });
    }

    let intervalId = null;

    if (immediate && refreshMs > 0) {
      intervalId = window.setInterval(() => {
        run({ force: true, keepData: true });
      }, refreshMs);
    }

    return () => {
      mountedRef.current = false;

      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }

      if (controllerRef.current) {
        controllerRef.current.abort();
      }
    };
    // The caller owns the dependency list; loader is kept in a ref so a
    // new inline function identity does not restart the request loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depsKey, immediate, refreshMs, run]);

  const sameKey = state.key === depsKey;

  return {
    data: sameKey ? state.data : null,
    loading: sameKey ? state.loading : immediate,
    error: sameKey ? state.error : "",
    reload,
    setData: (value) =>
      setState((previous) => ({
        ...previous,
        key: depsKey,
        data:
          typeof value === "function" ? value(previous.data) : value
      }))
  };
}
