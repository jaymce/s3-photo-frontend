import React, { useState, useEffect } from 'react';
import { Upload, Folder, Image, Trash2, ArrowLeft, Home, RefreshCw, AlertCircle } from 'lucide-react';

// API Configuration - Update this with your backend URL
const API_BASE_URL = 'http://localhost:3001/api';

// Base S3 prefix for all operations - change this to your folder path
const BASE_PREFIX = 'photos/';

// Real S3 service with backend API calls
const s3Service = {
  async listObjects(prefix = '') {
    const fullPrefix = BASE_PREFIX + prefix;
    const response = await fetch(`${API_BASE_URL}/objects?prefix=${encodeURIComponent(fullPrefix)}`);
    if (!response.ok) throw new Error('Failed to load objects');
    const items = await response.json();
    // Strip BASE_PREFIX from returned keys for display
    return items.map(item => ({
      ...item,
      key: item.key.substring(BASE_PREFIX.length)
    }));
  },
  
  async getPresignedUrl(key) {
    const fullKey = BASE_PREFIX + key;
    const response = await fetch(`${API_BASE_URL}/presigned-url?key=${encodeURIComponent(fullKey)}`);
    if (!response.ok) throw new Error('Failed to get image URL');
    const data = await response.json();
    return data.url;
  },
  
  async uploadFile(file, prefix) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('prefix', BASE_PREFIX + prefix);
    
    const response = await fetch(`${API_BASE_URL}/upload`, {
      method: 'POST',
      body: formData
    });
    
    if (!response.ok) throw new Error('Failed to upload file');
    return await response.json();
  },
  
  async deleteObject(key) {
    const fullKey = BASE_PREFIX + key;
    const response = await fetch(`${API_BASE_URL}/objects?key=${encodeURIComponent(fullKey)}`, {
      method: 'DELETE'
    });
    
    if (!response.ok) throw new Error('Failed to delete object');
    return await response.json();
  }
};

// Component to load and display image thumbnails
function ImageThumbnail({ itemKey }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadImage = async () => {
      try {
        const url = await s3Service.getPresignedUrl(itemKey);
        if (mounted) {
          setImageUrl(url);
          setLoading(false);
        }
      } catch (err) {
        console.error('Error loading thumbnail:', err);
        if (mounted) {
          setError(true);
          setLoading(false);
        }
      }
    };

    loadImage();

    return () => {
      mounted = false;
    };
  }, [itemKey]);

  if (loading) {
    return <div className="animate-pulse bg-gray-200 w-full h-full" />;
  }

  if (error || !imageUrl) {
    return <Image size={48} className="text-gray-400" />;
  }

  return (
    <img 
      src={imageUrl} 
      alt={itemKey}
      className="w-full h-full object-cover"
      onError={() => setError(true)}
    />
  );
}

export default function S3PhotoManager() {
  const [currentPath, setCurrentPath] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadItems();
  }, [currentPath]);

  const loadItems = async () => {
    setLoading(true);
    setError(null);
    try {
      const objects = await s3Service.listObjects(currentPath);
      setItems(objects);
    } catch (err) {
      setError(`Error loading items: ${err.message}`);
      console.error('Error loading items:', err);
    } finally {
      setLoading(false);
    }
  };

  const navigateToFolder = (folderKey) => {
    setCurrentPath(folderKey);
  };

  const navigateUp = () => {
    const parts = currentPath.split('/').filter(p => p);
    parts.pop();
    setCurrentPath(parts.length > 0 ? parts.join('/') + '/' : '');
  };

  const navigateHome = () => {
    setCurrentPath('');
  };

  const getBreadcrumbs = () => {
    if (!currentPath) return [];
    const parts = currentPath.split('/').filter(p => p);
    return parts.map((part, index) => ({
      name: part,
      path: parts.slice(0, index + 1).join('/') + '/'
    }));
  };

  const handleFileUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;

    setUploading(true);
    setUploadProgress(0);
    setError(null);

    try {
      for (let i = 0; i < files.length; i++) {
        await s3Service.uploadFile(files[i], currentPath);
        setUploadProgress(Math.round(((i + 1) / files.length) * 100));
      }
      await loadItems();
    } catch (err) {
      setError(`Error uploading files: ${err.message}`);
      console.error('Error uploading files:', err);
    } finally {
      setUploading(false);
      setUploadProgress(0);
      event.target.value = '';
    }
  };

  const handleDelete = async (key, isFolder) => {
    const itemType = isFolder ? 'folder' : 'file';
    if (!confirm(`Delete this ${itemType}: ${key}?`)) return;
    
    setError(null);
    try {
      await s3Service.deleteObject(key);
      await loadItems();
    } catch (err) {
      setError(`Error deleting item: ${err.message}`);
      console.error('Error deleting item:', err);
    }
  };

  const viewImage = async (item) => {
    setError(null);
    try {
      const url = await s3Service.getPresignedUrl(item.key);
      setSelectedImage({ ...item, url });
    } catch (err) {
      setError(`Error loading image: ${err.message}`);
      console.error('Error loading image:', err);
    }
  };

  const formatSize = (bytes) => {
    if (bytes === 0 || bytes === null) return '-';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto p-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">S3 Photo Manager</h1>
          <p className="text-sm text-gray-600 mb-4">
            Bucket: <span className="font-mono bg-gray-100 px-2 py-1 rounded">walker-demo-001</span> 
            {' / '} 
            <span className="font-mono bg-gray-100 px-2 py-1 rounded">photos/</span>
          </p>
          
          {/* Error Alert */}
          {error && (
            <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
              <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
              <div className="flex-1">
                <p className="text-sm text-red-800">{error}</p>
              </div>
              <button
                onClick={() => setError(null)}
                className="text-red-600 hover:text-red-800"
              >
                ✕
              </button>
            </div>
          )}
          
          {/* Breadcrumbs */}
          <div className="flex items-center gap-2 mb-4 text-sm flex-wrap">
            <button
              onClick={navigateHome}
              className="flex items-center gap-1 text-blue-600 hover:text-blue-800"
            >
              <Home size={16} />
              <span>Root</span>
            </button>
            {getBreadcrumbs().map((crumb, index) => (
              <React.Fragment key={index}>
                <span className="text-gray-400">/</span>
                <button
                  onClick={() => navigateToFolder(crumb.path)}
                  className="text-blue-600 hover:text-blue-800"
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Actions */}
          <div className="flex gap-3 flex-wrap">
            {currentPath && (
              <button
                onClick={navigateUp}
                className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
              >
                <ArrowLeft size={18} />
                <span>Back</span>
              </button>
            )}
            
            <button
              onClick={loadItems}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50"
            >
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>

            <label className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
              <Upload size={18} />
              <span>
                {uploading ? `Uploading ${uploadProgress}%` : 'Upload Photos'}
              </span>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={handleFileUpload}
                disabled={uploading}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Items Grid */}
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            <p className="mt-4 text-gray-600">Loading...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-lg shadow-sm p-12 text-center">
            <Folder size={48} className="mx-auto text-gray-400 mb-4" />
            <p className="text-gray-600">No items in this folder</p>
            <p className="text-sm text-gray-500 mt-2">Upload some photos to get started</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {items.map((item) => (
              <div
                key={item.key}
                className="bg-white rounded-lg shadow-sm overflow-hidden hover:shadow-md transition-shadow"
              >
                {item.isFolder ? (
                  <div>
                    <button
                      onClick={() => navigateToFolder(item.key)}
                      className="w-full p-6 text-left hover:bg-gray-50"
                    >
                      <Folder size={48} className="text-blue-500 mb-3" />
                      <p className="font-medium text-gray-900 truncate">
                        {item.key.split('/').filter(p => p).pop()}
                      </p>
                    </button>
                    <div className="px-3 pb-3">
                      <button
                        onClick={() => handleDelete(item.key, true)}
                        className="flex items-center gap-1 text-xs text-red-600 hover:text-red-800"
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <button
                      onClick={() => viewImage(item)}
                      className="w-full aspect-video bg-gray-100 flex items-center justify-center hover:bg-gray-200 overflow-hidden relative"
                    >
                      <ImageThumbnail itemKey={item.key} />
                    </button>
                    <div className="p-3">
                      <p className="font-medium text-gray-900 text-sm truncate mb-1" title={item.key.split('/').pop()}>
                        {item.key.split('/').pop()}
                      </p>
                      <p className="text-xs text-gray-500">{formatSize(item.size)}</p>
                      <button
                        onClick={() => handleDelete(item.key, false)}
                        className="mt-2 flex items-center gap-1 text-xs text-red-600 hover:text-red-800"
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Image Viewer Modal */}
        {selectedImage && (
          <div
            className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center p-4 z-50"
            onClick={() => setSelectedImage(null)}
          >
            <div
              className="bg-white rounded-lg max-h-[90vh] overflow-auto"
              style={{ width: '800px', maxWidth: '90vw' }}
              onClick={e => e.stopPropagation()}
            >
              <div className="p-4 border-b flex justify-between items-center">
                <h3 className="font-semibold text-gray-900 truncate pr-4">
                  {selectedImage.key.split('/').pop()}
                </h3>
                <button
                  onClick={() => setSelectedImage(null)}
                  className="text-gray-500 hover:text-gray-700 text-2xl leading-none"
                >
                  ✕
                </button>
              </div>
              <img
                src={selectedImage.url}
                alt={selectedImage.key}
                style={{ width: '800px', maxWidth: '100%', height: 'auto' }}
              />
              <div className="p-4 bg-gray-50 text-sm text-gray-600 space-y-1">
                <p><strong>Size:</strong> {formatSize(selectedImage.size)}</p>
                <p><strong>Modified:</strong> {formatDate(selectedImage.modified)}</p>
                <p className="break-all"><strong>Path:</strong> {selectedImage.key}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
