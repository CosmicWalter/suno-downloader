export function encodeWave(audio) {
  const { numberOfChannels: channels, sampleRate, length } = audio;
  const dataSize = length * channels * 2;
  if (channels < 1 || channels > 2 || !length || dataSize > 192 * 1024 ** 2) {
    throw new Error('Unsupported audio dimensions');
  }
  const buffer = new ArrayBuffer(44 + dataSize);
  const header = new DataView(buffer);
  const writeText = (offset, value) => {
    for (let index = 0; index < value.length; index++) header.setUint8(offset + index, value.charCodeAt(index));
  };
  writeText(0, 'RIFF');
  header.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * channels * 2, true);
  header.setUint16(32, channels * 2, true);
  header.setUint16(34, 16, true);
  writeText(36, 'data');
  header.setUint32(40, dataSize, true);

  const samples = Array.from({ length: channels }, (_, channel) => audio.getChannelData(channel));
  let offset = 44;
  for (let frame = 0; frame < length; frame++) {
    for (const channel of samples) {
      const value = Math.max(-1, Math.min(1, channel[frame]));
      header.setInt16(offset, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  return buffer;
}
