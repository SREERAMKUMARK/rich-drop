// client/src/utils/cloudinaryUpload.js
// Upload image to Cloudinary using unsigned upload preset

export default async function cloudinaryUpload(file) {
  if (!file) return null;

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    console.error("❌ Missing Cloudinary environment variables");
    return null;
  }

  const url = `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", uploadPreset);

  try {
    const res = await fetch(url, {
      method: "POST",
      body: formData,
    });

    const data = await res.json();

    if (data.secure_url) {
      return data.secure_url;  // FULL permanent Cloudinary URL
    }

    console.error("Cloudinary Upload Error:", data);
    return null;
  } catch (err) {
    console.error("Cloudinary Upload Failed:", err);
    return null;
  }
}
