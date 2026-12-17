import React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";
import dayjs from "dayjs";
import * as localIcons from "@ant-design/icons";
import * as local from "antd";
const fallback = {
  App: local.App,
  Avatar: local.Avatar,
  Menu: local.Menu,
  Tabs: local.Tabs,
  Alert: local.Alert,
  AutoComplete: local.AutoComplete,
  Badge: local.Badge,
  Button: local.Button,
  Collapse: local.Collapse,
  DatePicker: local.DatePicker,
  Dropdown: local.Dropdown,
  Input: local.Input,
  Popconfirm: local.Popconfirm,
  Popover: local.Popover,
  Progress: local.Progress,
  Select: local.Select,
  Slider: local.Slider,
  Tag: local.Tag,
  TimePicker: local.TimePicker,
  Tooltip: local.Tooltip,
  Modal: local.Modal,
  Empty: local.Empty,
  Spin: local.Spin,
  Upload: local.Upload,
  Radio: local.Radio,
  Checkbox: local.Checkbox,
  InputNumber: local.InputNumber,
  Switch: local.Switch,
  Table: local.Table,
  Form: local.Form,
  ConfigProvider: local.ConfigProvider,
  Result: local.Result,
};
export let {
  App: AntApp,
  Avatar,
  Menu,
  Tabs,
  Alert,
  AutoComplete,
  Badge,
  Button,
  Collapse,
  DatePicker,
  Dropdown,
  Input,
  Popconfirm,
  Popover,
  Progress,
  Select,
  Slider,
  Tag,
  TimePicker,
  Tooltip,
  Modal,
  Empty,
  Spin,
  Upload,
  Radio,
  Checkbox,
  InputNumber,
  Switch,
  Table,
  Form,
  ConfigProvider,
  Result,
} = fallback;
let kit = fallback;
const nonce = (document.currentScript as HTMLScriptElement | null)?.nonce;
const env = window as Window & {
  antd?: typeof fallback & { version: string };
  icons?: Record<string, React.ComponentType>;
};
let pending: Promise<void> | undefined;
function load(src: string, hash: string) {
  return new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "no-referrer";
    script.integrity = "sha384-" + hash;
    script.nonce = nonce ?? "";
    const timeout = window.setTimeout(() => {
      script.remove();
      resolve(false);
    }, 4500);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      resolve(ok);
    }
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    script.src = src;
    document.head.append(script);
  });
}
// Both UMD libraries use the renderer's React instance. Never mix hook runtimes.
export function prepareOP(live: boolean) {
  return (pending ??= (async () => {
    if (!live || !nonce || navigator.onLine === false) {
      document.body.dataset.antd = "local";
      document.body.dataset.icons = "local";
      return;
    }
    // The Ant Design browser build reads React 19 client roots from the ReactDOM global.
    Object.assign(window, {
      React,
      ReactDOM: { ...ReactDOM, ...ReactDOMClient },
      dayjs,
    });
    const [antd, icons] = await Promise.all([
      load(
        "https://cdn.jsdelivr.net/npm/antd@6.7.4/dist/antd.min.js",
        "imE6vgcBICSAXLsCYH//QCr4b722fxaCViPI3nwC7goY8QVWGmSlloFw6OSLPD0y",
      ),
      load(
        "https://cdn.jsdelivr.net/npm/@ant-design/icons@6.3.4/dist/index.umd.min.js",
        "j22YuGPnttz+1dlQF0lurDt8ZideGo0qaEVngW0TbWrrl7WZPBmRVVU3xuGwVwOO",
      ),
    ]);
    if (
      antd &&
      env.antd?.version === local.version &&
      Object.keys(fallback).every((k) => k in env.antd!)
    )
      kit = env.antd;
    ({
      App: AntApp,
      Avatar,
      Menu,
      Tabs,
      Alert,
      AutoComplete,
      Badge,
      Button,
      Collapse,
      DatePicker,
      Dropdown,
      Input,
      Popconfirm,
      Popover,
      Progress,
      Select,
      Slider,
      Tag,
      TimePicker,
      Tooltip,
      Modal,
      Empty,
      Spin,
      Upload,
      Radio,
      Checkbox,
      InputNumber,
      Switch,
      Table,
      Form,
      ConfigProvider,
      Result,
    } = kit);
    document.body.dataset.antd = kit === fallback ? "local" : "cdn";
    document.body.dataset.icons =
      icons && env.icons?.SearchOutlined ? "cdn" : "local";
  })());
}
export function icon(name: string) {
  if (!/^[A-Z][a-zA-Z0-9]+(?:Outlined|Filled|TwoTone)$/.test(name)) return;
  const icons =
    document.body.dataset.icons === "cdn" && env.icons ? env.icons : localIcons;
  if (Object.hasOwn(icons, name))
    return icons[name as keyof typeof icons] as React.ComponentType;
}
