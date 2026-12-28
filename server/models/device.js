import { makeId, nowIso, readStore, writeStore } from "./jsonStore.js";
import { hasSupabase, supabaseRequest } from "./supabase.js";

function normalizeName(name) {
  return String(name || "").trim();
}

export async function listDevices(userId) {
  if (hasSupabase()) {
    return (await supabaseRequest(
      `devices?user_id=eq.${encodeURIComponent(userId)}&select=*&order=created_at.asc`,
    )) || [];
  }
  const store = await readStore();
  return store.devices.filter((device) => device.user_id === userId);
}

export async function createDevice(userId, input) {
  const now = nowIso();
  const device = {
    id: makeId("dev"),
    user_id: userId,
    device_name: normalizeName(input.device_name),
    device_type: String(input.device_type || "").trim(),
    status: String(input.status || "off"),
    location: String(input.location || "").trim(),
    external_device_id: String(input.external_device_id || "").trim(),
    created_at: now,
    updated_at: now,
  };

  if (!device.device_name || !device.device_type) {
    throw new Error("设备名称和类型不能为空");
  }

  if (hasSupabase()) {
    const rows = await supabaseRequest("devices", {
      method: "POST",
      body: device,
      prefer: "return=representation",
    });
    return rows?.[0] || device;
  }

  const store = await readStore();
  store.devices.push(device);
  await writeStore(store);
  return device;
}

export async function updateDevice(userId, id, input) {
  if (hasSupabase()) {
    const patch = { updated_at: nowIso() };
    if (input.device_name !== undefined) patch.device_name = normalizeName(input.device_name);
    if (input.device_type !== undefined) patch.device_type = String(input.device_type || "").trim();
    if (input.status !== undefined) patch.status = String(input.status || "off");
    if (input.location !== undefined) patch.location = String(input.location || "").trim();
    if (input.external_device_id !== undefined) {
      patch.external_device_id = String(input.external_device_id || "").trim();
    }
    const rows = await supabaseRequest(
      `devices?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(userId)}`,
      { method: "PATCH", body: patch, prefer: "return=representation" },
    );
    return rows?.[0] || null;
  }
  const store = await readStore();
  const index = store.devices.findIndex((device) => device.user_id === userId && device.id === id);
  if (index < 0) return null;
  const current = store.devices[index];
  store.devices[index] = {
    ...current,
    device_name: input.device_name === undefined ? current.device_name : normalizeName(input.device_name),
    device_type: input.device_type === undefined ? current.device_type : String(input.device_type || "").trim(),
    status: input.status === undefined ? current.status : String(input.status || "off"),
    location: input.location === undefined ? current.location : String(input.location || "").trim(),
    external_device_id:
      input.external_device_id === undefined
        ? current.external_device_id
        : String(input.external_device_id || "").trim(),
    updated_at: nowIso(),
  };
  await writeStore(store);
  return store.devices[index];
}

export async function deleteDevice(userId, id) {
  if (hasSupabase()) {
    const rows = await supabaseRequest(
      `devices?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(userId)}`,
      { method: "DELETE", prefer: "return=representation" },
    );
    return Boolean(rows?.length);
  }
  const store = await readStore();
  const before = store.devices.length;
  store.devices = store.devices.filter((device) => !(device.user_id === userId && device.id === id));
  await writeStore(store);
  return store.devices.length !== before;
}

export async function findDeviceByName(userId, deviceName) {
  const wanted = normalizeName(deviceName).toLowerCase();
  const devices = await listDevices(userId);
  return devices.find((device) => device.device_name.toLowerCase() === wanted) || null;
}

export async function executeDeviceControl(userId, deviceName, action, knownDevices = null) {
  const wanted = normalizeName(deviceName).toLowerCase();
  const device = Array.isArray(knownDevices)
    ? knownDevices.find((item) => normalizeName(item.device_name).toLowerCase() === wanted) || null
    : await findDeviceByName(userId, deviceName);
  if (!device) {
    return `没有找到名为 ${deviceName} 的设备，请先添加设备。`;
  }
  const normalizedAction = String(action || "").trim().toLowerCase();
  let status;
  let result;

  if (normalizedAction === "turn_on") {
    status = "on";
    result = `${device.device_name}已打开。`;
  } else if (normalizedAction === "turn_off") {
    status = "off";
    result = `${device.device_name}已关闭。`;
  } else if (normalizedAction.startsWith("set_temperature")) {
    const temperature = normalizedAction.match(/-?\d+(\.\d+)?/)?.[0];
    if (!temperature) {
      return "请告诉我想把温度设置到多少度。";
    }
    status = `${temperature}°C`;
    result = `${device.device_name}已调到${temperature}度。`;
  } else {
    return "暂不支持该操作。";
  }

  const updated = await updateDevice(userId, device.id, { status });
  return updated?.status === status ? result : "设备状态更新未确认，请在设备面板核对。";
}
